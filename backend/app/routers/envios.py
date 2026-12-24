import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import asdict
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path
from pydantic import BaseModel, ConfigDict, Field

from app import db, sincronizacion
from app.config import Config, obtener_config
from app.dependencias import Conexion
from app.proveedor_envios import (
    ErrorProveedor,
    Proveedor,
    RechazoProveedor,
    TiempoAgotado,
    obtener_proveedor,
)

router = APIRouter(prefix="/api", tags=["envios"])

Id = Annotated[int, Path(ge=1, le=2**63 - 1)]
ConfigActual = Annotated[Config, Depends(obtener_config)]
ProveedorActual = Annotated[Proveedor, Depends(obtener_proveedor)]

EstadoEnvio = Literal[
    "solicitado",
    "preparando",
    "en_transito",
    "con_problema",
    "devolucion_en_transito",
    "entregado",
    "cancelado",
    "devuelto",
]


def poner_al_dia(
    conexion: Conexion, config: ConfigActual, proveedor: ProveedorActual
) -> None:
    """Antes de mostrar envíos o pedidos, pregunta sus estados al proveedor.

    Si no responde, se muestra lo último guardado.
    """
    sincronizacion.sincronizar(conexion, proveedor, config, detener_al_fallar=True)


AlDia = Depends(poner_al_dia)


class LineaEnvioNueva(BaseModel):
    model_config = ConfigDict(extra="forbid")

    producto_id: int = Field(ge=1, le=2**63 - 1)
    cantidad: int = Field(ge=1, le=1_000_000)


class EnvioNuevo(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lineas: list[LineaEnvioNueva] = Field(min_length=1, max_length=100)
    servicio: Literal["estandar", "express", "mismo_dia"] = "estandar"


class LineaEnvio(BaseModel):
    producto_id: int
    sku: str
    nombre: str
    cantidad: int


class Envio(BaseModel):
    id: int
    pedido_id: int
    guia: str | None
    estado: EstadoEnvio
    llegada_informada: bool
    creado_en: str
    servicio: str
    costo_centavos: int | None
    entrega_estimada: str | None
    lineas: list[LineaEnvio]


class OpcionEnvio(BaseModel):
    servicio: str
    nombre: str
    precio_centavos: int
    dias_estimados: int
    entrega_estimada: str


class EventoRastreo(BaseModel):
    estado: str
    ciudad: str
    descripcion: str
    fecha: str


class Rastreo(BaseModel):
    ciudad_actual: str
    eventos: list[EventoRastreo]
    etiqueta_url: str | None


def _envio_o_404(conexion: sqlite3.Connection, envio_id: int) -> sqlite3.Row:
    envio: sqlite3.Row | None = db.obtener_envio(conexion, envio_id)
    if envio is None:
        raise HTTPException(404, "El envío no existe")
    return envio


def _salida(conexion: sqlite3.Connection, envio: sqlite3.Row) -> Envio:
    llego: bool = (
        envio["estado"] == "devolucion_en_transito"
        and envio["ultimo_estado_mcp"] == "devuelta"
    )
    lineas: list[sqlite3.Row] = db.listar_lineas_envio(conexion, envio["id"])
    return Envio(
        **{**dict(envio), "llegada_informada": llego},
        lineas=[LineaEnvio(**dict(linea)) for linea in lineas],
    )


@router.get("/envios", dependencies=[AlDia])
def listar_envios(conexion: Conexion, estado: EstadoEnvio | None = None) -> list[Envio]:
    return [_salida(conexion, envio) for envio in db.listar_envios(conexion, estado)]


def _lineas(datos: EnvioNuevo) -> dict[int, int]:
    lineas: dict[int, int] = {x.producto_id: x.cantidad for x in datos.lineas}
    if len(lineas) != len(datos.lineas):
        raise HTTPException(422, "Cada producto solo puede aparecer una vez")
    return lineas


@contextmanager
def _errores_de_envio() -> Iterator[None]:
    """Traduce los errores de datos y del proveedor a respuestas."""
    try:
        yield
    except db.PedidoInexistente:
        raise HTTPException(404, "El pedido no existe") from None
    except db.PedidoYaCancelado:
        raise HTTPException(409, "El pedido está cancelado") from None
    except db.ProductoInexistente:
        raise HTTPException(404, "El producto no está en el pedido") from None
    except db.UnidadesNoPendientes as error:
        raise HTTPException(
            409, f"No quedan tantas unidades por enviar de {error}"
        ) from None
    except db.PesoFaltante as error:
        raise HTTPException(409, f"Falta el peso del producto {error}") from None
    except RechazoProveedor as error:
        raise HTTPException(409, f"El proveedor rechazó el envío: {error}") from None
    except ErrorProveedor:
        raise HTTPException(503, "El proveedor de envíos no responde") from None


@router.get("/envios/ciudades")
def listar_ciudades(proveedor: ProveedorActual) -> list[str]:
    with _errores_de_envio():
        return proveedor.ciudades()


@router.post("/pedidos/{pedido_id}/envios/cotizacion")
def cotizar_envio(
    pedido_id: Id,
    datos: EnvioNuevo,
    conexion: Conexion,
    config: ConfigActual,
    proveedor: ProveedorActual,
) -> list[OpcionEnvio]:
    with _errores_de_envio():
        peso: int = db.peso_de_envio(conexion, pedido_id, _lineas(datos))
        pedido: sqlite3.Row = db.obtener_pedido(conexion, pedido_id)
        opciones = proveedor.cotizar(
            config.envios_remitente_ciudad, pedido["ciudad"], peso
        )
    return [OpcionEnvio(**asdict(opcion)) for opcion in opciones]


@router.get("/envios/{envio_id}/rastreo")
def rastrear_envio(
    envio_id: Id, conexion: Conexion, proveedor: ProveedorActual
) -> Rastreo:
    envio: sqlite3.Row = _envio_o_404(conexion, envio_id)
    rastreo = None
    if envio["guia"] is not None:
        with _errores_de_envio():
            rastreo = proveedor.rastrear(envio["guia"])
    if rastreo is None:
        raise HTTPException(404, "El proveedor no tiene información de este envío")
    return Rastreo(**asdict(rastreo))


@router.post("/pedidos/{pedido_id}/envios", status_code=201)
def crear_envio(
    pedido_id: Id,
    datos: EnvioNuevo,
    conexion: Conexion,
    config: ConfigActual,
    proveedor: ProveedorActual,
) -> Envio:
    lineas: dict[int, int] = _lineas(datos)
    if not (config.envios_remitente_nombre and config.envios_remitente_ciudad):
        raise HTTPException(
            409,
            "Faltan los datos del remitente: define ENVIOS_REMITENTE_NOMBRE y "
            "ENVIOS_REMITENTE_CIUDAD en backend/.env",
        )
    pedido: sqlite3.Row | None = db.obtener_pedido(conexion, pedido_id)
    if pedido is not None and not pedido["ciudad"]:
        raise HTTPException(409, "El pedido no tiene la ciudad del destinatario")
    with _errores_de_envio():
        envio_id: int = db.crear_envio(
            conexion, pedido_id=pedido_id, lineas=lineas, servicio=datos.servicio
        )
    try:
        sincronizacion.asegurar_guia(conexion, proveedor, config, envio_id)
    except TiempoAgotado:
        # Queda «solicitado»: la sincronización comprueba si la guía existe.
        pass
    except RechazoProveedor as error:
        db.descartar_envio(conexion, envio_id)
        raise HTTPException(409, f"El proveedor rechazó el envío: {error}")
    except ErrorProveedor:
        db.descartar_envio(conexion, envio_id)
        raise HTTPException(503, "El proveedor de envíos no responde")
    return _salida(conexion, _envio_o_404(conexion, envio_id))


def _pedir(
    conexion: sqlite3.Connection,
    config: Config,
    proveedor: Proveedor,
    envio_id: int,
    accion: str,
    estados: tuple[str, ...],
    rechazo: str,
) -> sqlite3.Row:
    """Anota la cancelación o devolución y la intenta en el momento."""
    with sincronizacion.CERROJO:
        try:
            if not db.marcar_pendiente(conexion, envio_id, accion, estados):
                raise HTTPException(404, "El envío no existe")
        except db.EstadoEnvioInvalido:
            raise HTTPException(409, rechazo)
        try:
            sincronizacion.procesar_envio(conexion, proveedor, config, envio_id)
        except ErrorProveedor:
            raise HTTPException(
                503,
                "El proveedor de envíos no responde; la solicitud quedó anotada "
                "y se reintentará",
            )
    return _envio_o_404(conexion, envio_id)


@router.post("/envios/{envio_id}/cancelar")
def cancelar_envio(
    envio_id: Id, conexion: Conexion, config: ConfigActual, proveedor: ProveedorActual
) -> Envio:
    rechazo: str = "Solo se puede cancelar un envío que todavía no salió"
    envio: sqlite3.Row = _pedir(
        conexion,
        config,
        proveedor,
        envio_id,
        "cancelar",
        sincronizacion.SIN_SALIR,
        rechazo,
    )
    if envio["estado"] != "cancelado":
        raise HTTPException(409, rechazo)
    return _salida(conexion, envio)


@router.post("/envios/{envio_id}/devolver")
def devolver_envio(
    envio_id: Id, conexion: Conexion, config: ConfigActual, proveedor: ProveedorActual
) -> Envio:
    rechazo: str = "Solo se puede devolver un envío que salió y no se ha entregado"
    envio: sqlite3.Row = _pedir(
        conexion,
        config,
        proveedor,
        envio_id,
        "devolver",
        sincronizacion.YA_SALIO,
        rechazo,
    )
    if envio["estado"] != "devolucion_en_transito":
        raise HTTPException(409, rechazo)
    return _salida(conexion, envio)


@router.post("/envios/{envio_id}/confirmar-recepcion")
def confirmar_recepcion(envio_id: Id, conexion: Conexion) -> Envio:
    try:
        if not db.confirmar_recepcion(conexion, envio_id):
            raise HTTPException(404, "El envío no existe")
    except db.EstadoEnvioInvalido:
        raise HTTPException(409, "Este envío no tiene una devolución por recibir")
    return _salida(conexion, _envio_o_404(conexion, envio_id))

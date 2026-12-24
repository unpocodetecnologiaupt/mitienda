"""Pone al día los envíos con el proveedor.

Nunca se llama al proveedor con una transacción de SQLite abierta.
"""

import asyncio
import logging
import sqlite3
import threading
from contextlib import closing

from app import db
from app.config import Config
from app.proveedor_envios import ErrorProveedor, Proveedor, RechazoProveedor, Solicitud

registro: logging.Logger = logging.getLogger(__name__)

# Las peticiones y la sincronización no deben pedir a la vez la guía de un envío.
CERROJO: threading.RLock = threading.RLock()

ESTADOS: dict[str, str] = {
    "creada": "preparando",
    "recolectada": "en_transito",
    "en_transito": "en_transito",
    "en_centro_local": "en_transito",
    "en_ruta": "en_transito",
    "entregada": "entregado",
    "incidencia": "con_problema",
    "en_devolucion": "devolucion_en_transito",
    # Ya llegó, pero solo el usuario cierra la devolución.
    "devuelta": "devolucion_en_transito",
    "cancelada": "cancelado",
}
SIN_SALIR: tuple[str, ...] = ("solicitado", "preparando")
YA_SALIO: tuple[str, ...] = ("en_transito", "con_problema")


def asegurar_guia(
    conexion: sqlite3.Connection, proveedor: Proveedor, config: Config, envio_id: int
) -> None:
    """Pide la guía que falte, comprobando antes que no exista ya."""
    with CERROJO:
        envio: sqlite3.Row | None = db.obtener_envio(conexion, envio_id)
        if envio is None or envio["estado"] != "solicitado":
            return
        # Única aunque se reinicie la base: el proveedor conserva sus guías.
        referencia: str = f"MT-{envio_id}-{envio['creado_en']}"
        guia = proveedor.buscar_por_referencia(referencia)
        if guia is None:
            if envio["pendiente"] == "cancelar":
                db.cambiar_estado_envio(conexion, envio_id, "cancelado")
                return
            datos: sqlite3.Row = db.datos_guia(conexion, envio_id)
            guia = proveedor.generar_guia(
                Solicitud(
                    referencia=referencia,
                    remitente_nombre=config.envios_remitente_nombre,
                    remitente_ciudad=config.envios_remitente_ciudad,
                    remitente_direccion=config.envios_remitente_direccion,
                    destinatario_nombre=datos["cliente"],
                    destinatario_ciudad=datos["ciudad"],
                    destinatario_direccion=datos["direccion"],
                    destinatario_telefono=datos["telefono"],
                    peso_gramos=datos["peso_gramos"],
                    contenido=datos["contenido"],
                    servicio=datos["servicio"],
                )
            )
        db.registrar_guia(
            conexion,
            envio_id,
            guia.numero,
            guia.transportista,
            guia.costo_centavos,
            guia.entrega_estimada,
        )


def _actualizar_estado(
    conexion: sqlite3.Connection, proveedor: Proveedor, envio: sqlite3.Row
) -> None:
    informado: str | None = proveedor.consultar_estado(envio["guia"])
    if informado is None:
        return
    nuevo: str | None = ESTADOS.get(informado)
    aviso: str | None = None
    if nuevo is None:
        nuevo, aviso = envio["estado"], f"Estado desconocido del proveedor: {informado}"
        registro.warning("Envío %s: %s", envio["id"], aviso)
    db.cambiar_estado_envio(conexion, envio["id"], nuevo, informado, aviso)


def procesar_envio(
    conexion: sqlite3.Connection, proveedor: Proveedor, config: Config, envio_id: int
) -> None:
    """Guía, estado y la cancelación o devolución pendiente de un envío."""
    with CERROJO:
        asegurar_guia(conexion, proveedor, config, envio_id)
        envio: sqlite3.Row | None = db.obtener_envio(conexion, envio_id)
        if envio is None or envio["guia"] is None:
            return
        # Primero el estado: pudo entregarse mientras se pedía la devolución.
        _actualizar_estado(conexion, proveedor, envio)
        envio = db.obtener_envio(conexion, envio_id)

        if envio["pendiente"] == "cancelar":
            if envio["estado"] in SIN_SALIR:
                try:
                    proveedor.cancelar(envio["guia"])
                except RechazoProveedor:
                    _actualizar_estado(conexion, proveedor, envio)
                else:
                    db.cambiar_estado_envio(
                        conexion, envio_id, "cancelado", "cancelada"
                    )
                    return
                envio = db.obtener_envio(conexion, envio_id)
            if envio["estado"] in YA_SALIO:
                # Ya no se puede cancelar: si el pedido está cancelado, se devuelve.
                pedido: sqlite3.Row = db.obtener_pedido(conexion, envio["pedido_id"])
                accion: str | None = "devolver" if pedido["cancelado_en"] else None
                db.marcar_pendiente(conexion, envio_id, accion, YA_SALIO)
                envio = db.obtener_envio(conexion, envio_id)

        if envio["pendiente"] == "devolver" and envio["estado"] in YA_SALIO:
            try:
                proveedor.solicitar_devolucion(envio["guia"])
            except RechazoProveedor:
                _actualizar_estado(conexion, proveedor, envio)
            else:
                db.cambiar_estado_envio(
                    conexion, envio_id, "devolucion_en_transito", "en_devolucion"
                )


def sincronizar(
    conexion: sqlite3.Connection,
    proveedor: Proveedor,
    config: Config,
    pedido_id: int | None = None,
    detener_al_fallar: bool = False,
) -> bool:
    """Procesa los envíos abiertos. Devuelve False si el proveedor falló en alguno."""
    bien: bool = True
    for envio in db.listar_envios_abiertos(conexion, pedido_id):
        try:
            procesar_envio(conexion, proveedor, config, envio["id"])
        except ErrorProveedor as error:
            registro.warning("Envío %s sin sincronizar: %r", envio["id"], error)
            bien = False
            # Una pantalla no debe esperar un timeout por cada envío.
            if detener_al_fallar and not isinstance(error, RechazoProveedor):
                break
    return bien


def _sincronizar_todo(proveedor: Proveedor, config: Config) -> bool:
    with closing(db.conectar(config.ruta_db)) as conexion:
        return sincronizar(conexion, proveedor, config)


async def repetir(proveedor: Proveedor, config: Config) -> None:
    """Sincroniza cada cierto tiempo; si hay fallos, espera cada vez más."""
    espera: int = config.envios_sync_segundos
    while True:
        await asyncio.sleep(espera)
        try:
            bien: bool = await asyncio.to_thread(_sincronizar_todo, proveedor, config)
        except Exception:  # noqa: BLE001
            # La tarea no debe morir por un fallo aislado.
            registro.exception("Falló la sincronización de envíos")
            bien = False
        maximo: int = config.envios_sync_segundos * 10
        espera = config.envios_sync_segundos if bien else min(espera * 2, maximo)

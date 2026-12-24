import sqlite3
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Path
from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from app import db, sincronizacion
from app.dependencias import Conexion
from app.routers.envios import AlDia, ConfigActual, ProveedorActual
from app.routers.inventario import Texto

router: APIRouter = APIRouter(prefix="/api/pedidos", tags=["pedidos"])

# Con estos topes el total de un pedido cabe en los enteros de 64 bits de SQLite.
MAXIMO_UNIDADES: int = 1_000_000
MAXIMO_LINEAS: int = 100

PedidoId = Annotated[int, Path(ge=1, le=2**63 - 1)]
EstadoPedido = Literal[
    "pendiente",
    "parcialmente_enviado",
    "enviado",
    "entregado",
    "cancelacion_en_proceso",
    "cancelado",
    "cerrado_parcial",
]


class LineaNueva(BaseModel):
    model_config = ConfigDict(extra="forbid")

    producto_id: Annotated[int, Field(ge=1, le=2**63 - 1)]
    cantidad: Annotated[int, Field(ge=1, le=MAXIMO_UNIDADES)]


def _sin_productos_repetidos(lineas: list[LineaNueva]) -> list[LineaNueva]:
    if len({linea.producto_id for linea in lineas}) < len(lineas):
        raise ValueError("Un producto no se puede repetir en el pedido")
    return lineas


class DatosEntrega(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cliente: Texto
    telefono: Texto
    direccion: Texto
    ciudad: Texto


class PedidoNuevo(DatosEntrega):
    lineas: Annotated[
        list[LineaNueva],
        Field(min_length=1, max_length=MAXIMO_LINEAS),
        AfterValidator(_sin_productos_repetidos),
    ]


class PedidoLinea(BaseModel):
    id: int
    producto_id: int
    nombre: str
    sku: str
    cantidad: int
    precio_centavos: int


class PedidoResumen(BaseModel):
    id: int
    cliente: str
    creado_en: str
    cancelado_en: str | None
    estado: EstadoPedido
    total_centavos: int


class Pedido(PedidoResumen):
    telefono: str
    direccion: str
    ciudad: str
    # Los datos de entrega se pueden cambiar: ni cancelado ni con envíos.
    editable: bool
    lineas: list[PedidoLinea]


def _pedido_o_404(conexion: sqlite3.Connection, fila: sqlite3.Row | None) -> Pedido:
    if fila is None:
        raise HTTPException(404, "Pedido no encontrado")
    lineas: list[PedidoLinea] = [
        PedidoLinea(**linea) for linea in db.listar_lineas_pedido(conexion, fila["id"])
    ]
    editable: bool = fila["cancelado_en"] is None and not db.tiene_envios_vigentes(
        conexion, fila["id"]
    )
    return Pedido(**fila, lineas=lineas, editable=editable)


@router.get("", dependencies=[AlDia])
def listar_pedidos(
    conexion: Conexion, estado: EstadoPedido | None = None
) -> list[PedidoResumen]:
    return [PedidoResumen(**fila) for fila in db.listar_pedidos(conexion, estado)]


@router.get("/{pedido_id}", dependencies=[AlDia])
def obtener_pedido(conexion: Conexion, pedido_id: PedidoId) -> Pedido:
    return _pedido_o_404(conexion, db.obtener_pedido(conexion, pedido_id))


@router.post("", status_code=201)
def crear_pedido(conexion: Conexion, datos: PedidoNuevo) -> Pedido:
    try:
        fila: sqlite3.Row | None = db.crear_pedido(conexion, **datos.model_dump())
    except db.ProductoInexistente as error:
        raise HTTPException(404, f"No existe el producto {error}") from None
    except db.ProductoInactivo as error:
        raise HTTPException(409, f"El producto «{error}» está inactivo") from None
    except db.StockInsuficiente as error:
        raise HTTPException(409, f"No hay stock suficiente de «{error}»") from None
    return _pedido_o_404(conexion, fila)


@router.put("/{pedido_id}/entrega")
def actualizar_entrega(
    conexion: Conexion, pedido_id: PedidoId, datos: DatosEntrega
) -> Pedido:
    try:
        fila: sqlite3.Row | None = db.actualizar_entrega(
            conexion, pedido_id, **datos.model_dump()
        )
    except db.PedidoYaCancelado:
        raise HTTPException(409, "El pedido está cancelado") from None
    except db.PedidoConEnvios:
        raise HTTPException(
            409, "El pedido ya tiene envíos; cancélalos antes de cambiar sus datos"
        ) from None
    return _pedido_o_404(conexion, fila)


@router.post("/{pedido_id}/cancelar")
def cancelar_pedido(
    conexion: Conexion,
    pedido_id: PedidoId,
    config: ConfigActual,
    proveedor: ProveedorActual,
) -> Pedido:
    try:
        fila: sqlite3.Row | None = db.cancelar_pedido(conexion, pedido_id)
    except db.PedidoYaCancelado:
        raise HTTPException(409, "El pedido ya está cancelado") from None
    if fila is not None:
        # Si el proveedor falla, queda anotado y la sincronización lo reintenta.
        sincronizacion.sincronizar(conexion, proveedor, config, pedido_id)
        fila = db.obtener_pedido(conexion, pedido_id)
    return _pedido_o_404(conexion, fila)

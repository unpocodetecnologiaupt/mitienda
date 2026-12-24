import sqlite3
from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Query
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

from app import db
from app.dependencias import Conexion

router: APIRouter = APIRouter(prefix="/api/productos", tags=["inventario"])

# Los topes evitan desbordar los enteros de 64 bits de SQLite.
MAXIMO: int = 1_000_000_000


def _distinto_de_cero(valor: int) -> int:
    if valor == 0:
        raise ValueError("La cantidad no puede ser cero")
    return valor


Texto = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]
Cantidad = Annotated[int, Field(ge=0, le=MAXIMO)]
ProductoId = Annotated[int, Path(ge=1, le=2**63 - 1)]


class ProductoNuevo(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nombre: Texto
    sku: Texto
    precio_centavos: Cantidad
    stock: Cantidad = 0
    stock_minimo: Cantidad = 0
    peso_gramos: Cantidad = 0


class ProductoCambios(BaseModel):
    """Los campos omitidos o nulos no cambian. El stock tiene su propio endpoint."""

    model_config = ConfigDict(extra="forbid")

    nombre: Texto | None = None
    sku: Texto | None = None
    precio_centavos: Cantidad | None = None
    stock_minimo: Cantidad | None = None
    peso_gramos: Cantidad | None = None
    activo: bool | None = None


class AjusteStock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cantidad: Annotated[
        int,
        Field(ge=-MAXIMO, le=MAXIMO, description="Positiva suma, negativa resta"),
        AfterValidator(_distinto_de_cero),
    ]


class Producto(BaseModel):
    id: int
    nombre: str
    sku: str
    precio_centavos: int
    stock: int
    stock_minimo: int
    peso_gramos: int
    activo: bool


def _producto_o_404(fila: sqlite3.Row | None) -> Producto:
    if fila is None:
        raise HTTPException(404, "Producto no encontrado")
    return Producto(**fila)


@router.get("")
def listar_productos(
    conexion: Conexion,
    busqueda: Annotated[str, Query(max_length=200)] = "",
    stock_bajo: bool = False,
) -> list[Producto]:
    filas: list[sqlite3.Row] = db.listar_productos(
        conexion, busqueda.strip(), stock_bajo
    )
    return [Producto(**fila) for fila in filas]


@router.get("/{producto_id}")
def obtener_producto(conexion: Conexion, producto_id: ProductoId) -> Producto:
    return _producto_o_404(db.obtener_producto(conexion, producto_id))


@router.post("", status_code=201)
def crear_producto(conexion: Conexion, datos: ProductoNuevo) -> Producto:
    try:
        return Producto(**db.crear_producto(conexion, datos.model_dump()))
    except db.SkuDuplicado:
        raise HTTPException(409, "Ya existe un producto con ese SKU") from None


@router.patch("/{producto_id}")
def actualizar_producto(
    conexion: Conexion, producto_id: ProductoId, cambios: ProductoCambios
) -> Producto:
    try:
        return _producto_o_404(
            db.actualizar_producto(conexion, producto_id, cambios.model_dump())
        )
    except db.SkuDuplicado:
        raise HTTPException(409, "Ya existe un producto con ese SKU") from None


@router.post("/{producto_id}/ajuste-stock")
def ajustar_stock(
    conexion: Conexion, producto_id: ProductoId, ajuste: AjusteStock
) -> Producto:
    try:
        return _producto_o_404(db.ajustar_stock(conexion, producto_id, ajuste.cantidad))
    except db.StockInsuficiente:
        raise HTTPException(409, "No hay stock suficiente para restar") from None

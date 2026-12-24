import sqlite3
from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Query
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

from app import db
from app.dependencias import Conexion
from app.routers.inventario import Texto

router: APIRouter = APIRouter(prefix="/api/proveedores", tags=["proveedores"])

ProveedorId = Annotated[int, Path(ge=1, le=2**63 - 1)]
ProductoId = Annotated[int, Field(ge=1, le=2**63 - 1)]
Telefono = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=3,
        max_length=30,
        pattern=r"^\+?[0-9 ()\-]+$",
    ),
]
MAXIMO_PRODUCTOS: int = 500


def _sin_repetidos(ids: list[int]) -> list[int]:
    if len(set(ids)) < len(ids):
        raise ValueError("Un producto no se puede repetir en el proveedor")
    return ids


ListaProductos = Annotated[
    list[ProductoId],
    Field(max_length=MAXIMO_PRODUCTOS),
    AfterValidator(_sin_repetidos),
]


class ProveedorNuevo(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nombre: Texto
    telefono: Telefono
    producto_ids: ListaProductos = Field(default_factory=list)


class ProveedorCambios(BaseModel):
    """Los campos omitidos o nulos no cambian. Si mandas producto_ids, reemplaza la lista."""

    model_config = ConfigDict(extra="forbid")

    nombre: Texto | None = None
    telefono: Telefono | None = None
    producto_ids: ListaProductos | None = None


class ProductoDeProveedor(BaseModel):
    id: int
    nombre: str
    sku: str


class Proveedor(BaseModel):
    id: int
    nombre: str
    telefono: str
    productos: list[ProductoDeProveedor]


def _proveedor_o_404(
    conexion: sqlite3.Connection, fila: sqlite3.Row | None
) -> Proveedor:
    if fila is None:
        raise HTTPException(404, "Proveedor no encontrado")
    productos: list[ProductoDeProveedor] = [
        ProductoDeProveedor(**p)
        for p in db.productos_de_proveedor(conexion, fila["id"])
    ]
    return Proveedor(**fila, productos=productos)


@router.get("")
def listar_proveedores(
    conexion: Conexion,
    busqueda: Annotated[str, Query(max_length=200)] = "",
) -> list[Proveedor]:
    return [
        _proveedor_o_404(conexion, fila)
        for fila in db.listar_proveedores(conexion, busqueda.strip())
    ]


@router.get("/{proveedor_id}")
def obtener_proveedor(conexion: Conexion, proveedor_id: ProveedorId) -> Proveedor:
    return _proveedor_o_404(conexion, db.obtener_proveedor(conexion, proveedor_id))


@router.post("", status_code=201)
def crear_proveedor(conexion: Conexion, datos: ProveedorNuevo) -> Proveedor:
    try:
        fila: sqlite3.Row = db.crear_proveedor(conexion, **datos.model_dump())
    except db.ProductoInexistente:
        raise HTTPException(422, "Hay productos que no existen") from None
    return _proveedor_o_404(conexion, fila)


@router.patch("/{proveedor_id}")
def actualizar_proveedor(
    conexion: Conexion, proveedor_id: ProveedorId, cambios: ProveedorCambios
) -> Proveedor:
    try:
        fila: sqlite3.Row | None = db.actualizar_proveedor(
            conexion, proveedor_id, **cambios.model_dump()
        )
    except db.ProductoInexistente:
        raise HTTPException(422, "Hay productos que no existen") from None
    return _proveedor_o_404(conexion, fila)


@router.delete("/{proveedor_id}", status_code=204)
def borrar_proveedor(conexion: Conexion, proveedor_id: ProveedorId) -> None:
    if not db.borrar_proveedor(conexion, proveedor_id):
        raise HTTPException(404, "Proveedor no encontrado")

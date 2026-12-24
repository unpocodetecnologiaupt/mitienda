import sqlite3
from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Query
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

from app import db
from app.dependencias import Conexion
from app.routers.inventario import Texto

router: APIRouter = APIRouter(prefix="/api/sucursales", tags=["sucursales"])

SucursalId = Annotated[int, Path(ge=1, le=2**63 - 1)]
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
Horario = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
]
MAXIMO_PRODUCTOS: int = 500


def _sin_repetidos(ids: list[int]) -> list[int]:
    if len(set(ids)) < len(ids):
        raise ValueError("Un producto no se puede repetir en la sucursal")
    return ids


ListaProductos = Annotated[
    list[ProductoId],
    Field(max_length=MAXIMO_PRODUCTOS),
    AfterValidator(_sin_repetidos),
]


class SucursalNueva(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nombre: Texto
    telefono: Telefono
    encargado: Texto
    horario: Horario
    producto_ids: ListaProductos = Field(default_factory=list)


class SucursalCambios(BaseModel):
    """Los campos omitidos o nulos no cambian. Si mandas producto_ids, reemplaza la lista."""

    model_config = ConfigDict(extra="forbid")

    nombre: Texto | None = None
    telefono: Telefono | None = None
    encargado: Texto | None = None
    horario: Horario | None = None
    producto_ids: ListaProductos | None = None


class ProductoDeSucursal(BaseModel):
    id: int
    nombre: str
    sku: str


class Sucursal(BaseModel):
    id: int
    nombre: str
    telefono: str
    encargado: str
    horario: str
    productos: list[ProductoDeSucursal]


def _sucursal_o_404(conexion: sqlite3.Connection, fila: sqlite3.Row | None) -> Sucursal:
    if fila is None:
        raise HTTPException(404, "Sucursal no encontrada")
    productos: list[ProductoDeSucursal] = [
        ProductoDeSucursal(**p) for p in db.productos_de_sucursal(conexion, fila["id"])
    ]
    return Sucursal(**fila, productos=productos)


@router.get("")
def listar_sucursales(
    conexion: Conexion,
    busqueda: Annotated[str, Query(max_length=200)] = "",
) -> list[Sucursal]:
    return [
        _sucursal_o_404(conexion, fila)
        for fila in db.listar_sucursales(conexion, busqueda.strip())
    ]


@router.get("/{sucursal_id}")
def obtener_sucursal(conexion: Conexion, sucursal_id: SucursalId) -> Sucursal:
    return _sucursal_o_404(conexion, db.obtener_sucursal(conexion, sucursal_id))


@router.post("", status_code=201)
def crear_sucursal(conexion: Conexion, datos: SucursalNueva) -> Sucursal:
    try:
        fila: sqlite3.Row = db.crear_sucursal(conexion, **datos.model_dump())
    except db.ProductoInexistente:
        raise HTTPException(422, "Hay productos que no existen") from None
    return _sucursal_o_404(conexion, fila)


@router.patch("/{sucursal_id}")
def actualizar_sucursal(
    conexion: Conexion, sucursal_id: SucursalId, cambios: SucursalCambios
) -> Sucursal:
    try:
        fila: sqlite3.Row | None = db.actualizar_sucursal(
            conexion, sucursal_id, **cambios.model_dump()
        )
    except db.ProductoInexistente:
        raise HTTPException(422, "Hay productos que no existen") from None
    return _sucursal_o_404(conexion, fila)


@router.delete("/{sucursal_id}", status_code=204)
def borrar_sucursal(conexion: Conexion, sucursal_id: SucursalId) -> None:
    if not db.borrar_sucursal(conexion, sucursal_id):
        raise HTTPException(404, "Sucursal no encontrada")

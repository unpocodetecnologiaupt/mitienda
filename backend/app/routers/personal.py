import sqlite3
from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Query
from pydantic import BaseModel, ConfigDict, Field

from app import db
from app.dependencias import Conexion
from app.routers.inventario import Texto

router: APIRouter = APIRouter(prefix="/api/personal", tags=["personal"])

PersonaId = Annotated[int, Path(ge=1, le=2**63 - 1)]
Edad = Annotated[int, Field(ge=14, le=100)]
Antiguedad = Annotated[int, Field(ge=0, le=80)]


class PersonaNueva(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nombre: Texto
    edad: Edad
    puesto: Texto
    antiguedad: Antiguedad


class PersonaCambios(BaseModel):
    """Los campos omitidos o nulos no cambian."""

    model_config = ConfigDict(extra="forbid")

    nombre: Texto | None = None
    edad: Edad | None = None
    puesto: Texto | None = None
    antiguedad: Antiguedad | None = None


class Persona(BaseModel):
    id: int
    nombre: str
    edad: int
    puesto: str
    antiguedad: int


def _persona_o_404(fila: sqlite3.Row | None) -> Persona:
    if fila is None:
        raise HTTPException(404, "Persona no encontrada")
    return Persona(**fila)


@router.get("")
def listar_personal(
    conexion: Conexion,
    busqueda: Annotated[str, Query(max_length=200)] = "",
) -> list[Persona]:
    return [
        _persona_o_404(fila) for fila in db.listar_personal(conexion, busqueda.strip())
    ]


@router.get("/{persona_id}")
def obtener_persona(conexion: Conexion, persona_id: PersonaId) -> Persona:
    return _persona_o_404(db.obtener_persona(conexion, persona_id))


@router.post("", status_code=201)
def crear_persona(conexion: Conexion, datos: PersonaNueva) -> Persona:
    return _persona_o_404(db.crear_persona(conexion, **datos.model_dump()))


@router.patch("/{persona_id}")
def actualizar_persona(
    conexion: Conexion, persona_id: PersonaId, cambios: PersonaCambios
) -> Persona:
    return _persona_o_404(
        db.actualizar_persona(conexion, persona_id, **cambios.model_dump())
    )


@router.delete("/{persona_id}", status_code=204)
def borrar_persona(conexion: Conexion, persona_id: PersonaId) -> None:
    if not db.borrar_persona(conexion, persona_id):
        raise HTTPException(404, "Persona no encontrada")

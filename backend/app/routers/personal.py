from typing import Annotated, Self

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, model_validator

from app import db
from app.comunes import IdRuta, o_404
from app.dependencias import Conexion
from app.routers.inventario import Texto

router: APIRouter = APIRouter(prefix="/api/personal", tags=["personal"])

NO_ENCONTRADA: str = "Persona no encontrada"
EDAD_MINIMA: int = 14

Edad = Annotated[int, Field(ge=14, le=100)]
Antiguedad = Annotated[int, Field(ge=0, le=80)]


def antiguedad_valida(edad: int, antiguedad: int) -> bool:
    """Nadie empieza a trabajar antes de los 14 años: antigüedad <= edad - 14."""
    return antiguedad <= edad - EDAD_MINIMA


class PersonaNueva(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nombre: Texto
    edad: Edad
    puesto: Texto
    antiguedad: Antiguedad

    @model_validator(mode="after")
    def revisar_antiguedad(self) -> Self:
        if not antiguedad_valida(self.edad, self.antiguedad):
            raise ValueError("La antigüedad no puede ser mayor que la edad menos 14")
        return self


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


@router.get("")
def listar_personal(
    conexion: Conexion,
    busqueda: Annotated[str, Query(max_length=200)] = "",
) -> list[Persona]:
    return [
        o_404(fila, Persona, NO_ENCONTRADA)
        for fila in db.listar_personal(conexion, busqueda.strip())
    ]


@router.get("/{persona_id}")
def obtener_persona(conexion: Conexion, persona_id: IdRuta) -> Persona:
    return o_404(db.obtener_persona(conexion, persona_id), Persona, NO_ENCONTRADA)


@router.post("", status_code=201)
def crear_persona(conexion: Conexion, datos: PersonaNueva) -> Persona:
    return o_404(
        db.crear_persona(conexion, **datos.model_dump()), Persona, NO_ENCONTRADA
    )


@router.patch("/{persona_id}")
def actualizar_persona(
    conexion: Conexion, persona_id: IdRuta, cambios: PersonaCambios
) -> Persona:
    actual = db.obtener_persona(conexion, persona_id)
    if actual is None:
        raise HTTPException(404, NO_ENCONTRADA)
    # La regla usa el valor final: un cambio de edad se compara con la antigüedad guardada.
    edad: int = cambios.edad if cambios.edad is not None else actual["edad"]
    antiguedad: int = (
        cambios.antiguedad if cambios.antiguedad is not None else actual["antiguedad"]
    )
    if not antiguedad_valida(edad, antiguedad):
        raise HTTPException(
            422, "La antigüedad no puede ser mayor que la edad menos 14"
        )
    return o_404(
        db.actualizar_persona(conexion, persona_id, **cambios.model_dump()),
        Persona,
        NO_ENCONTRADA,
    )


@router.delete("/{persona_id}", status_code=204)
def borrar_persona(conexion: Conexion, persona_id: IdRuta) -> None:
    if not db.borrar_persona(conexion, persona_id):
        raise HTTPException(404, NO_ENCONTRADA)

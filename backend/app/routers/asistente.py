from typing import Annotated, Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app import asistente
from app.config import Config, obtener_config

router: APIRouter = APIRouter(prefix="/api/asistente", tags=["asistente"])


class Mensaje(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    rol: Literal["usuario", "asistente"]
    texto: str = Field(min_length=1, max_length=10_000)


class Pregunta(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mensajes: list[Mensaje] = Field(min_length=1, max_length=200)

    @field_validator("mensajes")
    @classmethod
    def termina_en_pregunta(cls, mensajes: list[Mensaje]) -> list[Mensaje]:
        if mensajes[-1].rol != "usuario":
            raise ValueError("El último mensaje debe ser del usuario")
        return mensajes


class Respuesta(BaseModel):
    respuesta: str
    consultas: list[str]


def obtener_transporte() -> httpx.AsyncBaseTransport | None:
    """None usa la red; las pruebas lo reemplazan por un modelo simulado."""
    return None


@router.post("")
async def preguntar(
    pregunta: Pregunta,
    config: Annotated[Config, Depends(obtener_config)],
    transporte: Annotated[httpx.AsyncBaseTransport | None, Depends(obtener_transporte)],
) -> Respuesta:
    historial: list[tuple[str, str]] = [
        ("user" if m.rol == "usuario" else "assistant", m.texto)
        for m in pregunta.mensajes
    ]
    try:
        texto, consultas = await asistente.responder(config, historial, transporte)
    except asistente.AsistenteNoDisponible as error:
        raise HTTPException(503, str(error)) from error
    return Respuesta(respuesta=texto, consultas=consultas)

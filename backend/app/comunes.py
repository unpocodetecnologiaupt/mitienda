"""Piezas que usan varias áreas: id de ruta y respuesta 404."""

import sqlite3
from typing import Annotated

from fastapi import HTTPException, Path
from pydantic import BaseModel

IdRuta = Annotated[int, Path(ge=1, le=2**63 - 1)]


def o_404[T: BaseModel](fila: sqlite3.Row | None, modelo: type[T], mensaje: str) -> T:
    """Convierte una fila en `modelo`, o responde 404 si no existe."""
    if fila is None:
        raise HTTPException(404, mensaje)
    return modelo(**fila)

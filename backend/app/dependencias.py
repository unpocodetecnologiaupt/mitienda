import sqlite3
from collections.abc import Iterator
from contextlib import closing
from typing import Annotated

from fastapi import Depends

from app import db
from app.config import Config, obtener_config


def obtener_conexion(
    config: Annotated[Config, Depends(obtener_config)],
) -> Iterator[sqlite3.Connection]:
    with closing(db.conectar(config.ruta_db)) as conexion:
        yield conexion


Conexion = Annotated[sqlite3.Connection, Depends(obtener_conexion)]

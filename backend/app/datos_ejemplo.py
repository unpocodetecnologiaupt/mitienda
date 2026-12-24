"""Datos ficticios para desarrollo. Uso: python -m app.datos_ejemplo"""

import logging
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Any

from app import db
from app.config import obtener_config

# id, nombre, sku, precio_centavos, stock, stock_minimo, activo, peso_gramos
# El stock ya tiene descontados los pedidos de abajo.
PRODUCTOS: list[tuple[Any, ...]] = [
    (1, "Café molido 500 g", "CAF-500", 18900, 24, 10, 1, 520),
    (2, "Taza de cerámica", "TAZ-001", 12500, 5, 5, 1, 350),  # Justo en el mínimo
    (3, "Prensa francesa 1 L", "PRE-100", 54900, 2, 4, 1, 900),
    (4, "Filtros de papel (100)", "FIL-100", 8900, 60, 20, 1, 120),
    (5, "Molino manual", "MOL-001", 72900, 8, 3, 1, 800),
    (6, "Termo de acero 750 ml", "TER-750", 45900, 0, 5, 1, 400),
    (7, "Té verde 100 g", "TEV-100", 13900, 31, 10, 1, 130),
    (8, "Azúcar mascabado 1 kg", "AZU-001", 6500, 40, 15, 1, 1050),
    (9, "Báscula digital", "BAS-001", 38900, 12, 4, 1, 450),
    (10, "Jarra térmica (descontinuada)", "JAR-001", 61900, 1, 3, 0, 700),
]

# id, cliente, telefono, direccion, creado_en, cancelado_en, ciudad
PEDIDOS: list[tuple[Any, ...]] = [
    (
        1,
        "Ana Ejemplo",
        "555-0101",
        "Calle Uno 1",
        "2026-12-01T15:00:00Z",
        None,
        "Puebla",
    ),
    (
        2,
        "Bruno Ejemplo",
        "555-0102",
        "Calle Dos 2",
        "2026-12-03T16:30:00Z",
        None,
        "Puebla",
    ),
    (
        3,
        "Carla Ejemplo",
        "555-0103",
        "Calle Tres 3",
        "2026-12-05T18:00:00Z",
        None,
        "Puebla",
    ),
    (
        4,
        "Diego Ejemplo",
        "555-0104",
        "Calle Cuatro 4",
        "2026-12-08T14:15:00Z",
        None,
        "Puebla",
    ),
    (
        5,
        "Elena Ejemplo",
        "555-0105",
        "Calle Cinco 5",
        "2026-12-10T17:45:00Z",
        "2026-12-14T15:00:00Z",
        "Puebla",
    ),
    (
        6,
        "Fabio Ejemplo",
        "555-0106",
        "Calle Seis 6",
        "2026-12-12T19:20:00Z",
        "2026-12-13T14:00:00Z",
        "Puebla",
    ),
    (
        7,
        "Gloria Ejemplo",
        "555-0107",
        "Calle Siete 7",
        "2026-12-17T15:10:00Z",
        None,
        "Puebla",
    ),
    (
        8,
        "Hugo Ejemplo",
        "555-0108",
        "Calle Ocho 8",
        "2026-12-19T20:00:00Z",
        None,
        "Puebla",
    ),
]

# id, pedido_id, producto_id, cantidad, precio_centavos
PEDIDO_LINEAS: list[tuple[Any, ...]] = [
    (1, 1, 1, 2, 18900),
    (2, 1, 2, 1, 12500),
    (3, 2, 5, 1, 72900),
    (4, 3, 4, 5, 8900),
    (5, 3, 9, 1, 38900),
    (6, 4, 3, 1, 54900),
    (7, 5, 7, 3, 13900),
    (8, 6, 8, 2, 6500),
    (9, 7, 1, 4, 18900),
    (10, 8, 6, 2, 45900),
    (11, 8, 2, 2, 12500),
]

# id, pedido_id, estado, guia, transportista, ultimo_estado_mcp,
# sincronizado_en, creado_en, actualizado_en
ENVIOS: list[tuple[Any, ...]] = [
    (
        1,
        1,
        "entregado",
        "SIM-0001",
        "Simulado",
        "entregado",
        "2026-12-04T18:00:00Z",
        "2026-12-02T15:00:00Z",
        "2026-12-04T18:00:00Z",
    ),
    (
        2,
        2,
        "con_problema",
        "SIM-0002",
        "Simulado",
        "con_problema",
        "2026-12-20T12:00:00Z",
        "2026-12-04T15:00:00Z",
        "2026-12-07T12:00:00Z",
    ),
    (
        3,
        3,
        "en_transito",
        "SIM-0003",
        "Simulado",
        "en_transito",
        "2026-12-20T12:00:00Z",
        "2026-12-06T15:00:00Z",
        "2026-12-07T09:00:00Z",
    ),
    (
        4,
        4,
        "preparando",
        "SIM-0004",
        "Simulado",
        "preparando",
        "2026-12-20T12:00:00Z",
        "2026-12-09T15:00:00Z",
        "2026-12-09T15:00:00Z",
    ),
    (
        5,
        5,
        "devolucion_en_transito",
        "SIM-0005",
        "Simulado",
        "devolucion_en_transito",
        "2026-12-20T12:00:00Z",
        "2026-12-11T15:00:00Z",
        "2026-12-14T15:00:00Z",
    ),
]

# envio_id, pedido_linea_id, cantidad (el pedido 3 queda enviado en parte)
ENVIO_LINEAS: list[tuple[Any, ...]] = [
    (1, 1, 2),
    (1, 2, 1),
    (2, 3, 1),
    (3, 4, 3),
    (4, 6, 1),
    (5, 7, 3),
]


def cargar(ruta: Path) -> None:
    db.crear_esquema(ruta)
    conexion: sqlite3.Connection
    with closing(db.conectar(ruta)) as conexion:
        db.insertar_datos_ejemplo(
            conexion,
            productos=PRODUCTOS,
            pedidos=PEDIDOS,
            pedido_lineas=PEDIDO_LINEAS,
            envios=ENVIOS,
            envio_lineas=ENVIO_LINEAS,
        )


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    try:
        cargar(obtener_config().ruta_db)
    except db.BaseConDatos:
        raise SystemExit("La base ya tiene datos; no se cambió nada.") from None
    logging.getLogger(__name__).info("Datos de ejemplo cargados.")

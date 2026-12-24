import sqlite3
from collections import Counter
from contextlib import closing
from pathlib import Path

import pytest

from app import datos_ejemplo, db


def test_carga_las_cantidades_pedidas(ruta_db: Path) -> None:
    datos_ejemplo.cargar(ruta_db)
    with closing(db.conectar(ruta_db)) as conexion:
        assert len(db.listar_productos(conexion)) == 10
    assert len(datos_ejemplo.PEDIDOS) == 8
    assert len(datos_ejemplo.ENVIOS) == 5


def test_no_carga_dos_veces(ruta_db: Path) -> None:
    datos_ejemplo.cargar(ruta_db)
    with pytest.raises(db.BaseConDatos):
        datos_ejemplo.cargar(ruta_db)
    with closing(db.conectar(ruta_db)) as conexion:
        assert len(db.listar_productos(conexion)) == 10


def test_si_falla_no_queda_nada_a_medias(
    ruta_db: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(datos_ejemplo, "ENVIO_LINEAS", [(999, 999, 1)])
    with pytest.raises(sqlite3.IntegrityError):
        datos_ejemplo.cargar(ruta_db)
    with closing(db.conectar(ruta_db)) as conexion:
        assert db.listar_productos(conexion) == []


def test_los_envios_cuadran_con_sus_pedidos() -> None:
    pedido_de_envio = {envio[0]: envio[1] for envio in datos_ejemplo.ENVIOS}
    lineas = {linea[0]: linea for linea in datos_ejemplo.PEDIDO_LINEAS}
    enviado: Counter[int] = Counter()
    for envio_id, linea_id, cantidad in datos_ejemplo.ENVIO_LINEAS:
        assert lineas[linea_id][1] == pedido_de_envio[envio_id]
        enviado[linea_id] += cantidad
    assert all(enviado[linea_id] <= lineas[linea_id][3] for linea_id in enviado)
    # Ningún pedido sin líneas ni envío vacío.
    assert {linea[1] for linea in lineas.values()} == {
        pedido[0] for pedido in datos_ejemplo.PEDIDOS
    }
    assert {linea[0] for linea in datos_ejemplo.ENVIO_LINEAS} == set(pedido_de_envio)

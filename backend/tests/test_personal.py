from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.ayudas import assert_ordena_por_nombre, crear_recurso

URL: str = "/api/personal"
NUEVA: dict[str, Any] = {
    "nombre": "Ana López",
    "edad": 34,
    "puesto": "Cajera",
    "antiguedad": 5,
}


def crear(cliente: TestClient, **cambios: Any) -> dict[str, Any]:
    return crear_recurso(cliente, URL, NUEVA, cambios)


def test_crear_y_obtener(cliente: TestClient) -> None:
    persona = crear(cliente)
    respuesta = cliente.get(f"{URL}/{persona['id']}")
    assert respuesta.status_code == 200
    assert respuesta.json() == NUEVA | {"id": persona["id"]}


def test_listar_base_vacia(cliente: TestClient) -> None:
    assert cliente.get(URL).json() == []


def test_listar_ordena_por_nombre(cliente: TestClient) -> None:
    assert_ordena_por_nombre(cliente, URL, NUEVA, ["Zoe", "ana"], ["ana", "Zoe"])


@pytest.mark.parametrize("busqueda", ["cajera", "CAJERA"])
def test_buscar_por_puesto(cliente: TestClient, busqueda: str) -> None:
    crear(cliente)
    crear(cliente, nombre="Pedro Ruiz", puesto="Bodeguero")
    respuesta = cliente.get(URL, params={"busqueda": busqueda})
    assert [p["nombre"] for p in respuesta.json()] == ["Ana López"]


def test_buscar_por_nombre(cliente: TestClient) -> None:
    crear(cliente)
    crear(cliente, nombre="Pedro Ruiz", puesto="Bodeguero")
    respuesta = cliente.get(URL, params={"busqueda": "lópez"})
    assert [p["nombre"] for p in respuesta.json()] == ["Ana López"]


def test_editar_solo_los_campos_enviados(cliente: TestClient) -> None:
    persona = crear(cliente)
    respuesta = cliente.patch(f"{URL}/{persona['id']}", json={"puesto": "Gerente"})
    assert respuesta.status_code == 200
    assert respuesta.json() == persona | {"puesto": "Gerente"}


def test_editar_inexistente_da_404(cliente: TestClient) -> None:
    respuesta = cliente.patch(f"{URL}/999", json={"edad": 40})
    assert respuesta.status_code == 404


def test_obtener_inexistente_da_404(cliente: TestClient) -> None:
    assert cliente.get(f"{URL}/999").status_code == 404


def test_borrar(cliente: TestClient) -> None:
    persona = crear(cliente)
    assert cliente.delete(f"{URL}/{persona['id']}").status_code == 204
    assert cliente.get(f"{URL}/{persona['id']}").status_code == 404


def test_borrar_inexistente_da_404(cliente: TestClient) -> None:
    assert cliente.delete(f"{URL}/999").status_code == 404


@pytest.mark.parametrize(
    "cambios",
    [
        {"edad": 10},
        {"edad": 101},
        {"antiguedad": -1},
        {"antiguedad": 81},
        {"nombre": "   "},
        {"puesto": ""},
        {"sueldo": 1000},
    ],
)
def test_crear_con_datos_invalidos_da_422(
    cliente: TestClient, cambios: dict[str, Any]
) -> None:
    respuesta = cliente.post(URL, json=NUEVA | cambios)
    assert respuesta.status_code == 422


@pytest.mark.parametrize(
    "cambios",
    [{"edad": 5}, {"puesto": "   "}, {"nombre": ""}],
)
def test_editar_con_dato_invalido_da_422(
    cliente: TestClient, cambios: dict[str, Any]
) -> None:
    persona = crear(cliente)
    respuesta = cliente.patch(f"{URL}/{persona['id']}", json=cambios)
    assert respuesta.status_code == 422


@pytest.mark.parametrize(
    "cambios",
    [{"edad": 16, "antiguedad": 80}, {"edad": 16, "antiguedad": 3}],
)
def test_crear_con_antiguedad_mayor_que_edad_menos_14_da_422(
    cliente: TestClient, cambios: dict[str, Any]
) -> None:
    respuesta = cliente.post(URL, json=NUEVA | cambios)
    assert respuesta.status_code == 422


def test_crear_con_antiguedad_justa_da_201(cliente: TestClient) -> None:
    persona = crear(cliente, edad=16, antiguedad=2)
    assert (persona["edad"], persona["antiguedad"]) == (16, 2)


def test_editar_edad_que_deja_antiguedad_mayor_da_422(cliente: TestClient) -> None:
    persona = crear(cliente, edad=34, antiguedad=5)
    respuesta = cliente.patch(f"{URL}/{persona['id']}", json={"edad": 16})
    assert respuesta.status_code == 422


def test_editar_antiguedad_mayor_que_la_edad_da_422(cliente: TestClient) -> None:
    persona = crear(cliente, edad=34, antiguedad=5)
    respuesta = cliente.patch(f"{URL}/{persona['id']}", json={"antiguedad": 30})
    assert respuesta.status_code == 422


def test_editar_edad_y_antiguedad_juntas_da_200(cliente: TestClient) -> None:
    persona = crear(cliente, edad=34, antiguedad=5)
    respuesta = cliente.patch(
        f"{URL}/{persona['id']}", json={"edad": 40, "antiguedad": 20}
    )
    assert respuesta.status_code == 200
    assert respuesta.json()["antiguedad"] == 20

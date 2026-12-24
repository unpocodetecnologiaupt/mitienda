from typing import Any

import pytest
from fastapi.testclient import TestClient

URL: str = "/api/personal"
NUEVA: dict[str, Any] = {
    "nombre": "Ana López",
    "edad": 34,
    "puesto": "Cajera",
    "antiguedad": 5,
}


def crear(cliente: TestClient, **cambios: Any) -> dict[str, Any]:
    respuesta = cliente.post(URL, json=NUEVA | cambios)
    assert respuesta.status_code == 201
    return respuesta.json()


def test_crear_y_obtener(cliente: TestClient) -> None:
    persona = crear(cliente)
    respuesta = cliente.get(f"{URL}/{persona['id']}")
    assert respuesta.status_code == 200
    assert respuesta.json() == NUEVA | {"id": persona["id"]}


def test_listar_base_vacia(cliente: TestClient) -> None:
    assert cliente.get(URL).json() == []


def test_listar_ordena_por_nombre(cliente: TestClient) -> None:
    crear(cliente, nombre="Zoe")
    crear(cliente, nombre="ana")
    nombres = [p["nombre"] for p in cliente.get(URL).json()]
    assert nombres == ["ana", "Zoe"]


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

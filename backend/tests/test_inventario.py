from typing import Any

import pytest
from fastapi.testclient import TestClient

URL: str = "/api/productos"
NUEVO: dict[str, Any] = {
    "nombre": "Café",
    "sku": "CAF-1",
    "precio_centavos": 1000,
    "stock": 10,
    "stock_minimo": 5,
}


def crear(cliente: TestClient, **cambios: Any) -> dict[str, Any]:
    respuesta = cliente.post(URL, json=NUEVO | cambios)
    assert respuesta.status_code == 201
    return respuesta.json()


def test_listar_datos_de_ejemplo(cliente_con_datos: TestClient) -> None:
    respuesta = cliente_con_datos.get(URL)
    assert respuesta.status_code == 200
    assert len(respuesta.json()) == 10


def test_listar_base_vacia(cliente: TestClient) -> None:
    assert cliente.get(URL).json() == []


@pytest.mark.parametrize("busqueda", ["cafe", "CAFÉ", " caf-5 "])
def test_buscar_ignora_tildes_y_mayusculas(
    cliente_con_datos: TestClient, busqueda: str
) -> None:
    respuesta = cliente_con_datos.get(URL, params={"busqueda": busqueda})
    assert [p["sku"] for p in respuesta.json()] == ["CAF-500"]


def test_buscar_trata_los_comodines_como_texto(cliente_con_datos: TestClient) -> None:
    assert cliente_con_datos.get(URL, params={"busqueda": "%"}).json() == []


def test_stock_bajo_incluye_el_limite_y_excluye_inactivos(cliente: TestClient) -> None:
    crear(cliente, sku="IGUAL", stock=5)
    crear(cliente, sku="ENCIMA", stock=6)
    inactivo = crear(cliente, sku="INACTIVO", stock=0)
    cliente.patch(f"{URL}/{inactivo['id']}", json={"activo": False})
    respuesta = cliente.get(URL, params={"stock_bajo": True})
    assert [p["sku"] for p in respuesta.json()] == ["IGUAL"]


def test_listar_filtro_invalido(cliente: TestClient) -> None:
    assert cliente.get(URL, params={"stock_bajo": "quizas"}).status_code == 422


def test_obtener_producto(cliente: TestClient) -> None:
    producto = crear(cliente)
    respuesta = cliente.get(f"{URL}/{producto['id']}")
    assert respuesta.status_code == 200
    assert respuesta.json() == NUEVO | {
        "id": producto["id"],
        "activo": True,
        "peso_gramos": 0,
    }


@pytest.mark.parametrize(
    ("metodo", "ruta", "cuerpo"),
    [
        ("GET", "/99", None),
        ("PATCH", "/99", {"nombre": "X"}),
        ("POST", "/99/ajuste-stock", {"cantidad": 1}),
    ],
)
def test_producto_inexistente(
    cliente: TestClient, metodo: str, ruta: str, cuerpo: dict[str, Any] | None
) -> None:
    respuesta = cliente.request(metodo, URL + ruta, json=cuerpo)
    assert respuesta.status_code == 404
    assert respuesta.json() == {"detail": "Producto no encontrado"}


def test_id_fuera_de_rango(cliente: TestClient) -> None:
    assert cliente.get(f"{URL}/{2**63}").status_code == 422


@pytest.mark.parametrize(
    "cambios",
    [
        {"nombre": "   "},
        {"precio_centavos": -1},
        {"precio_centavos": 10.5},
        {"stock": -1},
        {"stock": 2**63},
        {"desconocido": 1},
    ],
)
def test_crear_con_datos_invalidos(
    cliente: TestClient, cambios: dict[str, Any]
) -> None:
    assert cliente.post(URL, json=NUEVO | cambios).status_code == 422
    assert cliente.get(URL).json() == []


def test_error_de_validacion_en_espanol(cliente: TestClient) -> None:
    respuesta = cliente.post(URL, json=NUEVO | {"stock": -1})
    assert respuesta.json()["detail"] == [
        {
            "type": "greater_than_equal",
            "loc": ["body", "stock"],
            "msg": "Debe ser mayor o igual que 0",
        }
    ]


def test_crear_sku_duplicado(cliente: TestClient) -> None:
    crear(cliente)
    respuesta = cliente.post(URL, json=NUEVO | {"sku": "caf-1"})
    assert respuesta.status_code == 409


def test_actualizar_solo_lo_enviado(cliente: TestClient) -> None:
    producto = crear(cliente)
    respuesta = cliente.patch(
        f"{URL}/{producto['id']}", json={"precio_centavos": 0, "activo": False}
    )
    assert respuesta.status_code == 200
    assert respuesta.json() == producto | {"precio_centavos": 0, "activo": False}


def test_actualizar_no_acepta_stock(cliente: TestClient) -> None:
    producto = crear(cliente)
    ruta: str = f"{URL}/{producto['id']}"
    assert cliente.patch(ruta, json={"stock": 99}).status_code == 422
    assert cliente.get(ruta).json() == producto


def test_actualizar_sku_duplicado(cliente: TestClient) -> None:
    crear(cliente)
    otro = crear(cliente, sku="OTRO")
    respuesta = cliente.patch(f"{URL}/{otro['id']}", json={"sku": "CAF-1"})
    assert respuesta.status_code == 409


def test_ajustar_stock_suma_y_resta(cliente: TestClient) -> None:
    ruta: str = f"{URL}/{crear(cliente)['id']}/ajuste-stock"
    assert cliente.post(ruta, json={"cantidad": 5}).json()["stock"] == 15
    assert cliente.post(ruta, json={"cantidad": -15}).json()["stock"] == 0


def test_ajustar_stock_insuficiente(cliente: TestClient) -> None:
    producto = crear(cliente)
    ruta: str = f"{URL}/{producto['id']}"
    respuesta = cliente.post(f"{ruta}/ajuste-stock", json={"cantidad": -11})
    assert respuesta.status_code == 409
    assert cliente.get(ruta).json()["stock"] == 10


def test_ajustar_stock_en_cero(cliente: TestClient) -> None:
    ruta: str = f"{URL}/{crear(cliente)['id']}/ajuste-stock"
    assert cliente.post(ruta, json={"cantidad": 0}).status_code == 422


def test_cambiar_el_peso(cliente: TestClient) -> None:
    ruta: str = f"{URL}/{crear(cliente)['id']}"
    assert cliente.patch(ruta, json={"peso_gramos": 250}).json()["peso_gramos"] == 250
    assert cliente.patch(ruta, json={"peso_gramos": -1}).status_code == 422

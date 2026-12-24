from typing import Any

import pytest
from fastapi.testclient import TestClient

URL: str = "/api/proveedores"
NUEVO: dict[str, Any] = {"nombre": "Distribuidora Sur", "telefono": "555 0101"}


def ids_por_sku(cliente: TestClient) -> dict[str, int]:
    return {p["sku"]: p["id"] for p in cliente.get("/api/productos").json()}


def crear(cliente: TestClient, **cambios: Any) -> dict[str, Any]:
    respuesta = cliente.post(URL, json=NUEVO | cambios)
    assert respuesta.status_code == 201
    return respuesta.json()


def test_crear_y_obtener_con_sus_productos(cliente_con_datos: TestClient) -> None:
    ids = ids_por_sku(cliente_con_datos)
    proveedor = crear(cliente_con_datos, producto_ids=[ids["CAF-500"]])
    respuesta = cliente_con_datos.get(f"{URL}/{proveedor['id']}")
    assert respuesta.status_code == 200
    assert respuesta.json() == {
        "id": proveedor["id"],
        "nombre": "Distribuidora Sur",
        "telefono": "555 0101",
        "productos": [
            {
                "id": ids["CAF-500"],
                "nombre": proveedor["productos"][0]["nombre"],
                "sku": "CAF-500",
            }
        ],
    }


def test_listar_base_vacia(cliente: TestClient) -> None:
    assert cliente.get(URL).json() == []


def test_listar_ordena_por_nombre(cliente: TestClient) -> None:
    crear(cliente, nombre="Zeta")
    crear(cliente, nombre="alfa")
    nombres = [p["nombre"] for p in cliente.get(URL).json()]
    assert nombres == ["alfa", "Zeta"]


@pytest.mark.parametrize("busqueda", ["distribuidora", "SUR"])
def test_buscar_por_nombre(cliente: TestClient, busqueda: str) -> None:
    crear(cliente)
    crear(cliente, nombre="Otro")
    respuesta = cliente.get(URL, params={"busqueda": busqueda})
    assert [p["nombre"] for p in respuesta.json()] == ["Distribuidora Sur"]


def test_buscar_por_producto_que_surte(cliente_con_datos: TestClient) -> None:
    ids = ids_por_sku(cliente_con_datos)
    crear(cliente_con_datos, producto_ids=[ids["CAF-500"]])
    crear(cliente_con_datos, nombre="Otro")
    respuesta = cliente_con_datos.get(URL, params={"busqueda": "cafe"})
    assert [p["nombre"] for p in respuesta.json()] == ["Distribuidora Sur"]


def test_proveedor_inexistente(cliente: TestClient) -> None:
    respuesta = cliente.get(f"{URL}/99")
    assert respuesta.status_code == 404
    assert respuesta.json() == {"detail": "Proveedor no encontrado"}


@pytest.mark.parametrize(
    ("metodo", "ruta", "cuerpo"),
    [
        ("PATCH", "/99", {"nombre": "X"}),
        ("DELETE", "/99", None),
    ],
)
def test_proveedor_inexistente_al_cambiar(
    cliente: TestClient, metodo: str, ruta: str, cuerpo: dict[str, Any] | None
) -> None:
    respuesta = cliente.request(metodo, URL + ruta, json=cuerpo)
    assert respuesta.status_code == 404
    assert respuesta.json() == {"detail": "Proveedor no encontrado"}


def test_crear_con_producto_inexistente(cliente_con_datos: TestClient) -> None:
    respuesta = cliente_con_datos.post(URL, json=NUEVO | {"producto_ids": [9999]})
    assert respuesta.status_code == 422
    assert cliente_con_datos.get(URL).json() == []


@pytest.mark.parametrize(
    "cambios",
    [
        {"nombre": "   "},
        {"telefono": "12"},
        {"telefono": "llama al 555"},
        {"telefono": "5-5-5-" + "5" * 30},
        {"producto_ids": [1, 1]},
        {"desconocido": 1},
    ],
)
def test_crear_con_datos_invalidos(
    cliente: TestClient, cambios: dict[str, Any]
) -> None:
    assert cliente.post(URL, json=NUEVO | cambios).status_code == 422
    assert cliente.get(URL).json() == []


def test_error_de_telefono_en_espanol(cliente: TestClient) -> None:
    respuesta = cliente.post(URL, json=NUEVO | {"telefono": "llama"})
    assert respuesta.json()["detail"] == [
        {
            "type": "string_pattern_mismatch",
            "loc": ["body", "telefono"],
            "msg": "Usa solo números, espacios, paréntesis, guiones o un + al inicio",
        }
    ]


def test_actualizar_solo_lo_enviado(cliente_con_datos: TestClient) -> None:
    ids = ids_por_sku(cliente_con_datos)
    proveedor = crear(cliente_con_datos, producto_ids=[ids["CAF-500"]])
    respuesta = cliente_con_datos.patch(
        f"{URL}/{proveedor['id']}", json={"telefono": "555 9999"}
    )
    assert respuesta.status_code == 200
    assert respuesta.json() == proveedor | {"telefono": "555 9999"}


def test_actualizar_reemplaza_los_productos(cliente_con_datos: TestClient) -> None:
    ids = ids_por_sku(cliente_con_datos)
    proveedor = crear(cliente_con_datos, producto_ids=[ids["CAF-500"]])
    ruta: str = f"{URL}/{proveedor['id']}"
    respuesta = cliente_con_datos.patch(ruta, json={"producto_ids": []})
    assert respuesta.json()["productos"] == []
    respuesta = cliente_con_datos.patch(ruta, json={"producto_ids": [ids["CAF-500"]]})
    assert [p["sku"] for p in respuesta.json()["productos"]] == ["CAF-500"]


def test_actualizar_con_producto_inexistente(cliente_con_datos: TestClient) -> None:
    proveedor = crear(cliente_con_datos)
    ruta: str = f"{URL}/{proveedor['id']}"
    respuesta = cliente_con_datos.patch(ruta, json={"producto_ids": [9999]})
    assert respuesta.status_code == 422
    assert cliente_con_datos.get(ruta).json() == proveedor


def test_actualizar_con_datos_invalidos(cliente: TestClient) -> None:
    ruta: str = f"{URL}/{crear(cliente)['id']}"
    assert cliente.patch(ruta, json={"telefono": "x"}).status_code == 422
    assert cliente.patch(ruta, json={"nombre": ""}).status_code == 422


def test_borrar_no_toca_los_productos(cliente_con_datos: TestClient) -> None:
    ids = ids_por_sku(cliente_con_datos)
    proveedor = crear(cliente_con_datos, producto_ids=[ids["CAF-500"]])
    respuesta = cliente_con_datos.delete(f"{URL}/{proveedor['id']}")
    assert respuesta.status_code == 204
    assert cliente_con_datos.get(f"{URL}/{proveedor['id']}").status_code == 404
    assert cliente_con_datos.get(f"/api/productos/{ids['CAF-500']}").status_code == 200

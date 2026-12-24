from typing import Any

import pytest
from fastapi.testclient import TestClient

URL: str = "/api/sucursales"
NUEVA: dict[str, Any] = {
    "nombre": "Centro",
    "telefono": "555 0202",
    "encargado": "Ana López",
    "horario": "Lun-Sáb 9:00-19:00",
}


def ids_por_sku(cliente: TestClient) -> dict[str, int]:
    return {p["sku"]: p["id"] for p in cliente.get("/api/productos").json()}


def crear(cliente: TestClient, **cambios: Any) -> dict[str, Any]:
    respuesta = cliente.post(URL, json=NUEVA | cambios)
    assert respuesta.status_code == 201
    return respuesta.json()


def test_crear_y_obtener_con_sus_productos(cliente_con_datos: TestClient) -> None:
    ids = ids_por_sku(cliente_con_datos)
    sucursal = crear(cliente_con_datos, producto_ids=[ids["CAF-500"]])
    respuesta = cliente_con_datos.get(f"{URL}/{sucursal['id']}")
    assert respuesta.status_code == 200
    cuerpo = respuesta.json()
    assert cuerpo | {"productos": []} == NUEVA | {"id": sucursal["id"], "productos": []}
    assert [p["sku"] for p in cuerpo["productos"]] == ["CAF-500"]


def test_listar_base_vacia(cliente: TestClient) -> None:
    assert cliente.get(URL).json() == []


def test_listar_ordena_por_nombre(cliente: TestClient) -> None:
    crear(cliente, nombre="Zona Norte")
    crear(cliente, nombre="centro")
    nombres = [s["nombre"] for s in cliente.get(URL).json()]
    assert nombres == ["centro", "Zona Norte"]


@pytest.mark.parametrize("busqueda", ["centro", "CENTRO"])
def test_buscar_por_nombre(cliente: TestClient, busqueda: str) -> None:
    crear(cliente)
    crear(cliente, nombre="Norte")
    respuesta = cliente.get(URL, params={"busqueda": busqueda})
    assert [s["nombre"] for s in respuesta.json()] == ["Centro"]


def test_buscar_por_encargado(cliente: TestClient) -> None:
    crear(cliente)
    crear(cliente, nombre="Norte", encargado="Pedro Ruiz")
    respuesta = cliente.get(URL, params={"busqueda": "lópez"})
    assert [s["nombre"] for s in respuesta.json()] == ["Centro"]


def test_buscar_por_producto_que_vende(cliente_con_datos: TestClient) -> None:
    ids = ids_por_sku(cliente_con_datos)
    crear(cliente_con_datos, producto_ids=[ids["CAF-500"]])
    crear(cliente_con_datos, nombre="Norte")
    respuesta = cliente_con_datos.get(URL, params={"busqueda": "cafe"})
    assert [s["nombre"] for s in respuesta.json()] == ["Centro"]


def test_sucursal_inexistente(cliente: TestClient) -> None:
    respuesta = cliente.get(f"{URL}/99")
    assert respuesta.status_code == 404
    assert respuesta.json() == {"detail": "Sucursal no encontrada"}


@pytest.mark.parametrize(
    ("metodo", "ruta", "cuerpo"),
    [
        ("PATCH", "/99", {"nombre": "X"}),
        ("DELETE", "/99", None),
    ],
)
def test_sucursal_inexistente_al_cambiar(
    cliente: TestClient, metodo: str, ruta: str, cuerpo: dict[str, Any] | None
) -> None:
    respuesta = cliente.request(metodo, URL + ruta, json=cuerpo)
    assert respuesta.status_code == 404
    assert respuesta.json() == {"detail": "Sucursal no encontrada"}


def test_crear_con_producto_inexistente(cliente_con_datos: TestClient) -> None:
    respuesta = cliente_con_datos.post(URL, json=NUEVA | {"producto_ids": [9999]})
    assert respuesta.status_code == 422
    assert cliente_con_datos.get(URL).json() == []


@pytest.mark.parametrize(
    "cambios",
    [
        {"nombre": "   "},
        {"telefono": "12"},
        {"telefono": "llama al 555"},
        {"encargado": ""},
        {"horario": " "},
        {"horario": "x" * 121},
        {"producto_ids": [1, 1]},
        {"desconocido": 1},
    ],
)
def test_crear_con_datos_invalidos(
    cliente: TestClient, cambios: dict[str, Any]
) -> None:
    assert cliente.post(URL, json=NUEVA | cambios).status_code == 422
    assert cliente.get(URL).json() == []


def test_falta_el_encargado(cliente: TestClient) -> None:
    datos = {k: v for k, v in NUEVA.items() if k != "encargado"}
    respuesta = cliente.post(URL, json=datos)
    assert respuesta.status_code == 422
    assert respuesta.json()["detail"][0]["msg"] == "Campo obligatorio"


def test_actualizar_solo_lo_enviado(cliente: TestClient) -> None:
    sucursal = crear(cliente)
    respuesta = cliente.patch(
        f"{URL}/{sucursal['id']}", json={"horario": "Todos los días"}
    )
    assert respuesta.status_code == 200
    assert respuesta.json() == sucursal | {"horario": "Todos los días"}


def test_actualizar_reemplaza_los_productos(cliente_con_datos: TestClient) -> None:
    ids = ids_por_sku(cliente_con_datos)
    sucursal = crear(cliente_con_datos, producto_ids=[ids["CAF-500"]])
    ruta: str = f"{URL}/{sucursal['id']}"
    respuesta = cliente_con_datos.patch(ruta, json={"producto_ids": []})
    assert respuesta.json()["productos"] == []
    respuesta = cliente_con_datos.patch(ruta, json={"producto_ids": [ids["CAF-500"]]})
    assert [p["sku"] for p in respuesta.json()["productos"]] == ["CAF-500"]


def test_actualizar_con_producto_inexistente(cliente_con_datos: TestClient) -> None:
    sucursal = crear(cliente_con_datos)
    ruta: str = f"{URL}/{sucursal['id']}"
    assert (
        cliente_con_datos.patch(ruta, json={"producto_ids": [9999]}).status_code == 422
    )
    assert cliente_con_datos.get(ruta).json() == sucursal


def test_actualizar_con_datos_invalidos(cliente: TestClient) -> None:
    ruta: str = f"{URL}/{crear(cliente)['id']}"
    assert cliente.patch(ruta, json={"telefono": "x"}).status_code == 422
    assert cliente.patch(ruta, json={"encargado": " "}).status_code == 422


def test_borrar_no_toca_los_productos(cliente_con_datos: TestClient) -> None:
    ids = ids_por_sku(cliente_con_datos)
    sucursal = crear(cliente_con_datos, producto_ids=[ids["CAF-500"]])
    respuesta = cliente_con_datos.delete(f"{URL}/{sucursal['id']}")
    assert respuesta.status_code == 204
    assert cliente_con_datos.get(f"{URL}/{sucursal['id']}").status_code == 404
    assert cliente_con_datos.get(f"/api/productos/{ids['CAF-500']}").status_code == 200

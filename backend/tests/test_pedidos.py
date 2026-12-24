from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app import datos_ejemplo

URL: str = "/api/pedidos"
ENTREGA: dict[str, str] = {
    "cliente": "Ana",
    "telefono": "555-0101",
    "direccion": "Calle Uno 1",
    "ciudad": "Ciudad Ejemplo",
}
# Pedidos de datos_ejemplo; ninguno queda en cerrado_parcial.
ESTADOS_EJEMPLO: dict[str, list[int]] = {
    "pendiente": [8, 7, 4],
    "parcialmente_enviado": [3],
    "enviado": [2],
    "entregado": [1],
    "cancelacion_en_proceso": [5],
    "cancelado": [6],
    "cerrado_parcial": [],
}


def crear_producto(cliente: TestClient, sku: str, stock: int = 10) -> int:
    respuesta = cliente.post(
        "/api/productos",
        json={"nombre": sku, "sku": sku, "precio_centavos": 1000, "stock": stock},
    )
    assert respuesta.status_code == 201
    return respuesta.json()["id"]


def stock(cliente: TestClient, producto_id: int) -> int:
    return cliente.get(f"/api/productos/{producto_id}").json()["stock"]


def cuerpo(*lineas: tuple[int, int]) -> dict[str, Any]:
    return ENTREGA | {
        "lineas": [{"producto_id": p, "cantidad": cantidad} for p, cantidad in lineas]
    }


def cambiar_estado_envio(
    monkeypatch: pytest.MonkeyPatch, envio_id: int, estado: str
) -> None:
    envios = [
        (*e[:2], estado, *e[3:]) if e[0] == envio_id else e
        for e in datos_ejemplo.ENVIOS
    ]
    monkeypatch.setattr(datos_ejemplo, "ENVIOS", envios)


def test_crear_pedido(cliente: TestClient) -> None:
    a, b = crear_producto(cliente, "A"), crear_producto(cliente, "B")
    respuesta = cliente.post(URL, json=cuerpo((a, 3), (b, 10)))
    assert respuesta.status_code == 201
    pedido = respuesta.json()
    assert pedido["estado"] == "pendiente"
    assert pedido["cancelado_en"] is None
    assert pedido["creado_en"].endswith("Z")
    assert pedido["total_centavos"] == 13_000
    assert [(x["sku"], x["cantidad"]) for x in pedido["lineas"]] == [
        ("A", 3),
        ("B", 10),
    ]
    assert (stock(cliente, a), stock(cliente, b)) == (7, 0)
    assert cliente.get(f"{URL}/{pedido['id']}").json() == pedido


def test_el_pedido_conserva_el_precio_de_compra(cliente: TestClient) -> None:
    a = crear_producto(cliente, "A")
    pedido = cliente.post(URL, json=cuerpo((a, 2))).json()
    cliente.patch(f"/api/productos/{a}", json={"precio_centavos": 9999})
    assert cliente.get(f"{URL}/{pedido['id']}").json()["total_centavos"] == 2000


def test_si_falla_la_segunda_linea_no_cambia_nada(cliente: TestClient) -> None:
    a, b = crear_producto(cliente, "A"), crear_producto(cliente, "B", stock=1)
    respuesta = cliente.post(URL, json=cuerpo((a, 3), (b, 2)))
    assert respuesta.status_code == 409
    assert respuesta.json() == {"detail": "No hay stock suficiente de «B»"}
    assert (stock(cliente, a), stock(cliente, b)) == (10, 1)
    assert cliente.get(URL).json() == []


def test_crear_con_producto_inexistente(cliente: TestClient) -> None:
    a = crear_producto(cliente, "A")
    respuesta = cliente.post(URL, json=cuerpo((a, 1), (99, 1)))
    assert respuesta.status_code == 404
    assert respuesta.json() == {"detail": "No existe el producto 99"}
    assert stock(cliente, a) == 10


def test_crear_con_producto_inactivo(cliente: TestClient) -> None:
    a = crear_producto(cliente, "A")
    cliente.patch(f"/api/productos/{a}", json={"activo": False})
    respuesta = cliente.post(URL, json=cuerpo((a, 1)))
    assert respuesta.status_code == 409
    assert respuesta.json() == {"detail": "El producto «A» está inactivo"}
    assert stock(cliente, a) == 10


@pytest.mark.parametrize(
    ("cambios", "mensaje"),
    [
        ({"cliente": "  "}, "Debe tener al menos 1 caracteres"),
        ({"lineas": []}, "Debe tener al menos 1 elementos"),
        (cuerpo((1, 0)), "Debe ser mayor o igual que 1"),
        (cuerpo((1, 1), (1, 2)), "Un producto no se puede repetir en el pedido"),
        ({"estado": "entregado"}, "Campo no permitido"),
    ],
)
def test_crear_con_datos_invalidos(
    cliente: TestClient, cambios: dict[str, Any], mensaje: str
) -> None:
    a = crear_producto(cliente, "A")
    respuesta = cliente.post(URL, json=cuerpo((a, 1)) | cambios)
    assert respuesta.status_code == 422
    assert [e["msg"] for e in respuesta.json()["detail"]] == [mensaje]
    assert stock(cliente, a) == 10


def test_listar_pedidos_del_mas_nuevo_al_mas_viejo(
    cliente_con_datos: TestClient,
) -> None:
    respuesta = cliente_con_datos.get(URL)
    assert respuesta.status_code == 200
    assert [p["id"] for p in respuesta.json()] == [8, 7, 6, 5, 4, 3, 2, 1]


@pytest.mark.parametrize(("estado", "ids"), ESTADOS_EJEMPLO.items())
def test_filtrar_por_estado(
    cliente_con_datos: TestClient, estado: str, ids: list[int]
) -> None:
    pedidos = cliente_con_datos.get(URL, params={"estado": estado}).json()
    assert [p["id"] for p in pedidos] == ids
    assert all(p["estado"] == estado for p in pedidos)


def test_cancelado_con_una_parte_entregada_queda_cerrado_parcial(
    cliente: TestClient, ruta_db: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    cambiar_estado_envio(monkeypatch, 5, "entregado")
    datos_ejemplo.cargar(ruta_db)
    assert cliente.get(f"{URL}/5").json()["estado"] == "cerrado_parcial"


def test_filtrar_por_estado_desconocido(cliente: TestClient) -> None:
    assert cliente.get(URL, params={"estado": "perdido"}).status_code == 422


@pytest.mark.parametrize(("metodo", "ruta"), [("GET", "/99"), ("POST", "/99/cancelar")])
def test_pedido_inexistente(cliente: TestClient, metodo: str, ruta: str) -> None:
    respuesta = cliente.request(metodo, URL + ruta)
    assert respuesta.status_code == 404
    assert respuesta.json() == {"detail": "Pedido no encontrado"}


def test_cancelar_devuelve_todo_una_sola_vez(cliente: TestClient) -> None:
    a, b = crear_producto(cliente, "A"), crear_producto(cliente, "B")
    otro = crear_producto(cliente, "OTRO")
    cliente.post(URL, json=cuerpo((a, 1), (otro, 1)))
    pedido = cliente.post(URL, json=cuerpo((a, 3), (b, 4))).json()
    ruta: str = f"{URL}/{pedido['id']}/cancelar"

    respuesta = cliente.post(ruta)
    assert respuesta.status_code == 200
    assert respuesta.json()["estado"] == "cancelado"
    assert respuesta.json()["cancelado_en"] is not None

    repetida = cliente.post(ruta)
    assert repetida.status_code == 409
    assert repetida.json() == {"detail": "El pedido ya está cancelado"}
    # El otro pedido sigue vigente y conserva sus descuentos.
    assert [stock(cliente, p) for p in (a, b, otro)] == [9, 10, 9]


@pytest.mark.parametrize(
    ("pedido_id", "estado"),
    [
        (1, "cerrado_parcial"),
        (2, "cancelacion_en_proceso"),
        (3, "cancelacion_en_proceso"),
        (4, "cancelado"),
    ],
)
def test_cancelar_con_envios(
    cliente_con_datos: TestClient, pedido_id: int, estado: str
) -> None:
    respuesta = cliente_con_datos.post(f"{URL}/{pedido_id}/cancelar")
    assert respuesta.status_code == 200
    assert respuesta.json()["estado"] == estado


@pytest.mark.parametrize("estado", ["cancelado", "devuelto"])
def test_cancelar_con_el_envio_ya_en_el_almacen(
    cliente: TestClient, ruta_db: Path, monkeypatch: pytest.MonkeyPatch, estado: str
) -> None:
    cambiar_estado_envio(monkeypatch, 4, estado)
    datos_ejemplo.cargar(ruta_db)
    respuesta = cliente.post(f"{URL}/4/cancelar")
    assert respuesta.status_code == 200
    assert respuesta.json()["estado"] == "cancelado"
    assert stock(cliente, 3) == 3


def test_editar_los_datos_de_entrega(cliente_con_datos: TestClient) -> None:
    nuevos: dict[str, str] = ENTREGA | {"ciudad": "Puebla"}
    # El pedido 7 no tiene envíos.
    respuesta = cliente_con_datos.put(f"{URL}/7/entrega", json=nuevos)
    assert respuesta.status_code == 200
    assert respuesta.json()["ciudad"] == "Puebla"
    assert respuesta.json()["editable"]


@pytest.mark.parametrize(("pedido_id", "codigo"), [(1, 409), (6, 409), (99, 404)])
def test_no_editar_con_envios_cancelado_o_inexistente(
    cliente_con_datos: TestClient, pedido_id: int, codigo: int
) -> None:
    respuesta = cliente_con_datos.put(f"{URL}/{pedido_id}/entrega", json=ENTREGA)
    assert respuesta.status_code == codigo


def test_editar_con_datos_vacios(cliente_con_datos: TestClient) -> None:
    respuesta = cliente_con_datos.put(
        f"{URL}/7/entrega", json=ENTREGA | {"ciudad": " "}
    )
    assert respuesta.status_code == 422

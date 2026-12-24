from contextlib import closing
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app import db, sincronizacion
from app.config import obtener_config
from app.proveedor_envios import (
    Guia,
    ProveedorCaido,
    ProveedorSimulado,
    Solicitud,
    TiempoAgotado,
)


def crear_producto(cliente: TestClient, peso: int = 500, stock: int = 20) -> int:
    respuesta = cliente.post(
        "/api/productos",
        json={
            "nombre": "Café",
            "sku": f"CAF-{peso}-{stock}",
            "precio_centavos": 1000,
            "stock": stock,
            "peso_gramos": peso,
        },
    )
    assert respuesta.status_code == 201
    return respuesta.json()["id"]


def crear_pedido(cliente: TestClient, producto: int, cantidad: int = 10) -> int:
    respuesta = cliente.post(
        "/api/pedidos",
        json={
            "cliente": "Ana",
            "telefono": "555-0101",
            "direccion": "Calle Uno 1",
            "ciudad": "Ciudad Ejemplo",
            "lineas": [{"producto_id": producto, "cantidad": cantidad}],
        },
    )
    assert respuesta.status_code == 201
    return respuesta.json()["id"]


def enviar(cliente: TestClient, pedido: int, producto: int, cantidad: int) -> Any:
    return cliente.post(
        f"/api/pedidos/{pedido}/envios",
        json={"lineas": [{"producto_id": producto, "cantidad": cantidad}]},
    )


def stock(cliente: TestClient, producto: int) -> int:
    return cliente.get(f"/api/productos/{producto}").json()["stock"]


def estado_pedido(cliente: TestClient, pedido: int) -> str:
    return cliente.get(f"/api/pedidos/{pedido}").json()["estado"]


def envio(cliente: TestClient, envio_id: int) -> dict[str, Any]:
    todos: list[dict[str, Any]] = cliente.get("/api/envios").json()
    return next(e for e in todos if e["id"] == envio_id)


def sincronizar(ruta: Path, proveedor: ProveedorSimulado) -> bool:
    with closing(db.conectar(ruta)) as conexion:
        return sincronizacion.sincronizar(conexion, proveedor, obtener_config())


def fallar_con(error: type[Exception]) -> Any:
    def fallar(*_: object) -> None:
        raise error

    return fallar


def preparar(cliente: TestClient) -> tuple[int, int, dict[str, Any]]:
    """Un pedido de 10 con un envío de 5."""
    producto = crear_producto(cliente)
    pedido = crear_pedido(cliente, producto)
    return producto, pedido, enviar(cliente, pedido, producto, 5).json()


def test_crear_envio(cliente: TestClient, proveedor: ProveedorSimulado) -> None:
    producto = crear_producto(cliente)
    pedido = crear_pedido(cliente, producto)
    respuesta = enviar(cliente, pedido, producto, 4)
    assert respuesta.status_code == 201
    creado = respuesta.json()
    assert creado["estado"] == "preparando"
    assert creado["guia"] in proveedor.estados
    assert creado["lineas"][0]["cantidad"] == 4
    assert cliente.get("/api/envios").json() == [creado]

    sobra = enviar(cliente, pedido, producto, 7)
    assert sobra.status_code == 409


def test_crear_envio_con_errores(
    cliente: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    producto = crear_producto(cliente)
    sin_peso = crear_producto(cliente, peso=0)
    pedido = crear_pedido(cliente, producto)
    otro = crear_pedido(cliente, sin_peso)
    assert enviar(cliente, 99, producto, 1).status_code == 404
    assert enviar(cliente, pedido, sin_peso, 1).status_code == 404
    assert enviar(cliente, otro, sin_peso, 1).status_code == 409
    assert enviar(cliente, pedido, producto, 0).status_code == 422
    monkeypatch.setenv("ENVIOS_REMITENTE_CIUDAD", "")
    assert enviar(cliente, pedido, producto, 1).status_code == 409
    assert cliente.get("/api/envios").json() == []


def test_proveedor_caido_no_deja_envio(
    cliente: TestClient, proveedor: ProveedorSimulado, monkeypatch: pytest.MonkeyPatch
) -> None:
    producto = crear_producto(cliente)
    pedido = crear_pedido(cliente, producto)
    monkeypatch.setattr(proveedor, "generar_guia", fallar_con(ProveedorCaido))
    assert enviar(cliente, pedido, producto, 4).status_code == 503
    assert cliente.get("/api/envios").json() == []


def test_timeout_no_pide_dos_guias(
    cliente: TestClient,
    ruta_db: Path,
    proveedor: ProveedorSimulado,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    producto = crear_producto(cliente)
    pedido = crear_pedido(cliente, producto)
    pedidas: list[str] = []
    generar = proveedor.generar_guia

    def sin_respuesta(solicitud: Solicitud) -> Guia:
        pedidas.append(solicitud.referencia)
        generar(solicitud)
        raise TiempoAgotado

    monkeypatch.setattr(proveedor, "generar_guia", sin_respuesta)
    respuesta = enviar(cliente, pedido, producto, 4)
    assert respuesta.status_code == 201
    assert (respuesta.json()["estado"], respuesta.json()["guia"]) == (
        "solicitado",
        None,
    )
    assert sincronizar(ruta_db, proveedor)
    assert envio(cliente, respuesta.json()["id"])["estado"] == "preparando"
    assert len(pedidas) == 1


def test_cancelar_pedido_con_envios(
    cliente: TestClient, ruta_db: Path, proveedor: ProveedorSimulado
) -> None:
    producto = crear_producto(cliente)
    pedido = crear_pedido(cliente, producto)
    entregado = enviar(cliente, pedido, producto, 4).json()
    en_camino = enviar(cliente, pedido, producto, 5).json()
    proveedor.estados[entregado["guia"]] = "entregada"
    proveedor.estados[en_camino["guia"]] = "en_ruta"
    sincronizar(ruta_db, proveedor)
    assert estado_pedido(cliente, pedido) == "parcialmente_enviado"
    assert stock(cliente, producto) == 10

    cliente.post(f"/api/pedidos/{pedido}/cancelar")
    assert stock(cliente, producto) == 11
    assert estado_pedido(cliente, pedido) == "cancelacion_en_proceso"
    assert envio(cliente, en_camino["id"])["estado"] == "devolucion_en_transito"

    proveedor.estados[en_camino["guia"]] = "devuelta"
    sincronizar(ruta_db, proveedor)
    assert envio(cliente, en_camino["id"])["llegada_informada"]
    assert stock(cliente, producto) == 11

    ruta: str = f"/api/envios/{en_camino['id']}/confirmar-recepcion"
    assert cliente.post(ruta).json()["estado"] == "devuelto"
    assert cliente.post(ruta).status_code == 409
    assert stock(cliente, producto) == 16
    assert estado_pedido(cliente, pedido) == "cerrado_parcial"


def test_cancelar_envio(cliente: TestClient, proveedor: ProveedorSimulado) -> None:
    producto, pedido, creado = preparar(cliente)
    ruta: str = f"/api/envios/{creado['id']}/cancelar"
    assert cliente.post(ruta).json()["estado"] == "cancelado"
    assert cliente.post(ruta).status_code == 409
    assert cliente.post("/api/envios/99/cancelar").status_code == 404
    # El pedido sigue vigente: las unidades quedan pendientes, no vuelven al stock.
    assert stock(cliente, producto) == 10
    assert enviar(cliente, pedido, producto, 10).status_code == 201


def test_cancelar_un_envio_que_ya_salio(
    cliente: TestClient, proveedor: ProveedorSimulado
) -> None:
    _, _, creado = preparar(cliente)
    proveedor.estados[creado["guia"]] = "en_transito"
    assert cliente.post(f"/api/envios/{creado['id']}/cancelar").status_code == 409
    assert envio(cliente, creado["id"])["estado"] == "en_transito"


def test_devolver_envio(
    cliente: TestClient, ruta_db: Path, proveedor: ProveedorSimulado
) -> None:
    producto, _, creado = preparar(cliente)
    ruta: str = f"/api/envios/{creado['id']}/devolver"
    assert cliente.post(ruta).status_code == 409
    proveedor.estados[creado["guia"]] = "en_transito"
    sincronizar(ruta_db, proveedor)
    assert cliente.post(ruta).json()["estado"] == "devolucion_en_transito"
    assert cliente.post("/api/envios/99/devolver").status_code == 404
    assert stock(cliente, producto) == 10


def test_entregado_mientras_se_pedia_la_devolucion(
    cliente: TestClient, ruta_db: Path, proveedor: ProveedorSimulado
) -> None:
    _, _, creado = preparar(cliente)
    proveedor.estados[creado["guia"]] = "en_transito"
    sincronizar(ruta_db, proveedor)
    proveedor.estados[creado["guia"]] = "entregada"
    assert cliente.post(f"/api/envios/{creado['id']}/devolver").status_code == 409
    assert envio(cliente, creado["id"])["estado"] == "entregado"


def test_cancelacion_anotada_y_reintentada(
    cliente: TestClient,
    ruta_db: Path,
    proveedor: ProveedorSimulado,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, _, creado = preparar(cliente)
    with monkeypatch.context() as caido:
        caido.setattr(proveedor, "consultar_estado", fallar_con(ProveedorCaido))
        assert cliente.post(f"/api/envios/{creado['id']}/cancelar").status_code == 503
        assert not sincronizar(ruta_db, proveedor)
    assert sincronizar(ruta_db, proveedor)
    assert envio(cliente, creado["id"])["estado"] == "cancelado"


def test_estado_desconocido_no_cambia_el_envio(
    cliente: TestClient, ruta_db: Path, proveedor: ProveedorSimulado
) -> None:
    _, _, creado = preparar(cliente)
    proveedor.estados[creado["guia"]] = "teletransportada"
    assert sincronizar(ruta_db, proveedor)
    assert envio(cliente, creado["id"])["estado"] == "preparando"


def test_filtrar_envios(cliente_con_datos: TestClient) -> None:
    respuesta = cliente_con_datos.get(
        "/api/envios", params={"estado": "devolucion_en_transito"}
    )
    assert [e["pedido_id"] for e in respuesta.json()] == [5]
    invalido = cliente_con_datos.get("/api/envios", params={"estado": "perdido"})
    assert invalido.status_code == 422


def test_confirmar_recepcion_de_un_envio_inexistente(cliente: TestClient) -> None:
    assert cliente.post("/api/envios/99/confirmar-recepcion").status_code == 404


def test_consultar_pone_al_dia_los_estados(
    cliente: TestClient, proveedor: ProveedorSimulado
) -> None:
    _, pedido, creado = preparar(cliente)
    proveedor.estados[creado["guia"]] = "entregada"
    assert envio(cliente, creado["id"])["estado"] == "entregado"
    assert estado_pedido(cliente, pedido) == "parcialmente_enviado"


def test_consultar_con_el_proveedor_caido_muestra_lo_guardado(
    cliente: TestClient, proveedor: ProveedorSimulado, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, pedido, creado = preparar(cliente)
    monkeypatch.setattr(proveedor, "consultar_estado", fallar_con(ProveedorCaido))
    assert envio(cliente, creado["id"])["estado"] == "preparando"
    assert cliente.get(f"/api/pedidos/{pedido}").status_code == 200

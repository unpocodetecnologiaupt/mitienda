import json
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.proveedor_envios import (
    ProveedorCaido,
    ProveedorMCP,
    RechazoProveedor,
    TiempoAgotado,
)


def proveedor_con(texto: Any, error: bool = False) -> ProveedorMCP:
    """Un MCP falso que responde `texto` a cualquier herramienta."""

    def responder(peticion: httpx.Request) -> httpx.Response:
        cuerpo = json.loads(peticion.content)
        if cuerpo["method"] == "initialize":
            return httpx.Response(200, json={"result": {"protocolVersion": "x"}})
        if cuerpo["method"] != "tools/call":
            return httpx.Response(202)
        if isinstance(texto, Exception):
            raise texto
        contenido = texto if isinstance(texto, str) else json.dumps(texto)
        resultado = {"content": [{"text": contenido}], "isError": error}
        return httpx.Response(200, text=f"data: {json.dumps({'result': resultado})}\n")

    return ProveedorMCP("http://mcp.test", httpx.MockTransport(responder))


def test_exige_la_referencia_exacta() -> None:
    envio = {"guia": "MCH1", "precio": 10.5, "entrega_estimada": "2026-01-01"}
    mcp = proveedor_con([envio | {"referencia": "MT-12"}])
    assert mcp.buscar_por_referencia("MT-1") is None
    assert mcp.buscar_por_referencia("MT-12").costo_centavos == 1050


def test_guia_desconocida_y_rechazo() -> None:
    assert proveedor_con("No existe la guía X", True).consultar_estado("X") is None
    with pytest.raises(RechazoProveedor):
        proveedor_con("Sin cobertura", True).cotizar("A", "B", 100)


def test_timeout_con_la_peticion_enviada() -> None:
    with pytest.raises(TiempoAgotado):
        proveedor_con(httpx.ReadTimeout("lento")).ciudades()


def test_mcp_apagado() -> None:
    def fallar(_: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("apagado")

    with pytest.raises(ProveedorCaido):
        ProveedorMCP("http://mcp.test", httpx.MockTransport(fallar)).ciudades()


def test_ciudades_cotizacion_y_rastreo(cliente: TestClient) -> None:
    assert "Puebla" in cliente.get("/api/envios/ciudades").json()
    producto = cliente.post(
        "/api/productos",
        json={
            "nombre": "Té",
            "sku": "TE",
            "precio_centavos": 1,
            "stock": 5,
            "peso_gramos": 100,
        },
    ).json()["id"]
    pedido = {
        "cliente": "Ana",
        "telefono": "1",
        "direccion": "Calle 1",
        "ciudad": "Puebla",
        "lineas": [{"producto_id": producto, "cantidad": 2}],
    }
    numero = cliente.post("/api/pedidos", json=pedido).json()["id"]
    lineas = {"lineas": [{"producto_id": producto, "cantidad": 2}]}
    ruta = f"/api/pedidos/{numero}/envios"
    opciones = cliente.post(f"{ruta}/cotizacion", json=lineas)
    assert opciones.json()[0]["precio_centavos"] == 10_000
    assert cliente.get("/api/envios").json() == []
    envio = cliente.post(ruta, json=lineas).json()
    assert envio["costo_centavos"] == 10_000
    rastreo = cliente.get(f"/api/envios/{envio['id']}/rastreo")
    assert rastreo.json()["eventos"][0]["estado"] == "creada"
    assert cliente.get("/api/envios/99/rastreo").status_code == 404
    assert cliente.post(f"{ruta}/cotizacion", json=lineas).status_code == 409

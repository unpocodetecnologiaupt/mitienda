"""Ayudas que comparten las pruebas de las entidades con alta y listado."""

from typing import Any

from fastapi.testclient import TestClient


def crear_recurso(
    cliente: TestClient, url: str, base: dict[str, Any], cambios: dict[str, Any]
) -> dict[str, Any]:
    """Crea un recurso con `base` más `cambios`, y comprueba que respondió 201."""
    respuesta = cliente.post(url, json=base | cambios)
    assert respuesta.status_code == 201
    return respuesta.json()


def assert_ordena_por_nombre(
    cliente: TestClient,
    url: str,
    base: dict[str, Any],
    creados: list[str],
    esperado: list[str],
) -> None:
    """Crea un recurso por cada nombre y comprueba el orden del listado."""
    for nombre in creados:
        crear_recurso(cliente, url, base, {"nombre": nombre})
    nombres: list[str] = [fila["nombre"] for fila in cliente.get(url).json()]
    assert nombres == esperado

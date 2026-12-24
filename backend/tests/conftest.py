from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import datos_ejemplo
from app.main import app
from app.proveedor_envios import ProveedorSimulado, obtener_proveedor


@pytest.fixture
def ruta_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    ruta: Path = tmp_path / "prueba.db"
    monkeypatch.setenv("RUTA_DB", str(ruta))
    monkeypatch.setenv("ENVIOS_MCP_URL", "")
    # Vacías para que ninguna prueba hable con el modelo real de backend/.env.
    monkeypatch.setenv("LLM_BASE_URL", "")
    monkeypatch.setenv("LLM_API_KEY", "")
    monkeypatch.setenv("ENVIOS_REMITENTE_NOMBRE", "Tienda de Prueba")
    monkeypatch.setenv("ENVIOS_REMITENTE_CIUDAD", "Ciudad de Prueba")
    return ruta


@pytest.fixture
def proveedor() -> Iterator[ProveedorSimulado]:
    """Un proveedor simulado limpio en cada prueba."""
    simulado: ProveedorSimulado = ProveedorSimulado()
    app.dependency_overrides[obtener_proveedor] = lambda: simulado
    yield simulado
    del app.dependency_overrides[obtener_proveedor]


@pytest.fixture
def cliente(ruta_db: Path, proveedor: ProveedorSimulado) -> Iterator[TestClient]:
    """API con la base vacía."""
    with TestClient(app) as cliente:
        yield cliente


@pytest.fixture
def cliente_con_datos(cliente: TestClient, ruta_db: Path) -> TestClient:
    datos_ejemplo.cargar(ruta_db)
    return cliente

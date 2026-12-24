import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError

from app import db, sincronizacion
from app.config import Config, obtener_config
from app.errores import responder_validacion
from app.proveedor_envios import obtener_proveedor
from app.routers import (
    asistente,
    envios,
    inventario,
    pedidos,
    personal,
    proveedores,
    sucursales,
)


@asynccontextmanager
async def ciclo_de_vida(_: FastAPI) -> AsyncIterator[None]:
    config: Config = obtener_config()
    db.crear_esquema(config.ruta_db)
    tarea: asyncio.Task[None] = asyncio.create_task(
        sincronizacion.repetir(obtener_proveedor(), config)
    )
    yield
    tarea.cancel()
    with suppress(asyncio.CancelledError):
        await tarea


app: FastAPI = FastAPI(title="MiTienda", lifespan=ciclo_de_vida)
app.add_exception_handler(RequestValidationError, responder_validacion)
app.include_router(inventario.router)
app.include_router(pedidos.router)
app.include_router(envios.router)
app.include_router(proveedores.router)
app.include_router(sucursales.router)
app.include_router(personal.router)
app.include_router(asistente.router)

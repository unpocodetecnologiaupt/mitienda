"""Único módulo que habla con el proveedor de envíos.

Con ENVIOS_MCP_URL usa el MCP (ver docs/MCP_ENVIOS.md); sin él, un simulador en memoria.
"""

import json
from dataclasses import dataclass
from typing import Any, Protocol

import httpx

from app.config import obtener_config


class ErrorProveedor(Exception):
    pass


class ProveedorCaido(ErrorProveedor):
    """La petición no llegó al proveedor."""


class TiempoAgotado(ErrorProveedor):
    """No hubo respuesta: la operación pudo hacerse o no."""


class RechazoProveedor(ErrorProveedor):
    """El proveedor respondió que no puede hacer la operación."""


@dataclass(frozen=True)
class Solicitud:
    referencia: str
    remitente_nombre: str
    remitente_ciudad: str
    remitente_direccion: str
    destinatario_nombre: str
    destinatario_ciudad: str
    destinatario_direccion: str
    destinatario_telefono: str
    peso_gramos: int
    contenido: str
    servicio: str


@dataclass(frozen=True)
class Guia:
    numero: str
    transportista: str
    costo_centavos: int | None = None
    entrega_estimada: str | None = None


@dataclass(frozen=True)
class Cotizacion:
    servicio: str
    nombre: str
    precio_centavos: int
    dias_estimados: int
    entrega_estimada: str


@dataclass(frozen=True)
class Evento:
    estado: str
    ciudad: str
    descripcion: str
    fecha: str


@dataclass(frozen=True)
class Rastreo:
    ciudad_actual: str
    eventos: list[Evento]
    etiqueta_url: str | None


class Proveedor(Protocol):
    def ciudades(self) -> list[str]: ...

    def cotizar(
        self, origen: str, destino: str, peso_gramos: int
    ) -> list[Cotizacion]: ...

    def rastrear(self, numero: str) -> Rastreo | None: ...

    def generar_guia(self, solicitud: Solicitud) -> Guia: ...

    def buscar_por_referencia(self, referencia: str) -> Guia | None: ...

    def consultar_estado(self, numero: str) -> str | None:
        """Estado según el proveedor, o None si no conoce la guía."""
        ...

    def cancelar(self, numero: str) -> None: ...

    def solicitar_devolucion(self, numero: str) -> None: ...


CIUDADES_SIMULADAS: tuple[str, ...] = (
    "Ciudad de México",
    "Guadalajara",
    "Monterrey",
    "Puebla",
    "Querétaro",
)


class ProveedorSimulado:
    """Guarda las guías en memoria: se olvidan al reiniciar y los envíos no avanzan solos."""

    def __init__(self) -> None:
        self.guias: dict[str, Guia] = {}
        self.estados: dict[str, str] = {}

    def generar_guia(self, solicitud: Solicitud) -> Guia:
        guia: Guia = Guia(
            f"SIMG-{solicitud.referencia}",
            "Simulado",
            10_000,
            "2026-01-03T00:00:00Z",
        )
        self.guias[solicitud.referencia] = guia
        self.estados[guia.numero] = "creada"
        return guia

    def buscar_por_referencia(self, referencia: str) -> Guia | None:
        return self.guias.get(referencia)

    def consultar_estado(self, numero: str) -> str | None:
        return self.estados.get(numero)

    def cancelar(self, numero: str) -> None:
        # Una guía desconocida (de antes de reiniciar) se acepta.
        if self.estados.get(numero, "creada") not in ("creada", "cancelada"):
            raise RechazoProveedor("El paquete ya salió")
        self.estados[numero] = "cancelada"

    def solicitar_devolucion(self, numero: str) -> None:
        if self.estados.get(numero) in ("entregada", "cancelada"):
            raise RechazoProveedor("El envío ya está cerrado")
        self.estados[numero] = "en_devolucion"

    def ciudades(self) -> list[str]:
        return list(CIUDADES_SIMULADAS)

    def cotizar(self, origen: str, destino: str, peso_gramos: int) -> list[Cotizacion]:
        if destino not in CIUDADES_SIMULADAS:
            raise RechazoProveedor(f"Sin cobertura en «{destino}»")
        return [
            Cotizacion("estandar", "Estándar", 10_000, 2, "2026-01-03T00:00:00Z"),
            Cotizacion("express", "Express", 20_000, 1, "2026-01-02T00:00:00Z"),
        ]

    def rastrear(self, numero: str) -> Rastreo | None:
        estado: str | None = self.estados.get(numero)
        if estado is None:
            return None
        evento: Evento = Evento(estado, "Puebla", estado, "2026-01-01T00:00:00Z")
        return Rastreo("Puebla", [evento], None)


class ProveedorMCP:
    """Cliente mínimo del MCP sobre HTTP (JSON-RPC)."""

    # shortcut: httpx en vez del SDK oficial (no se pudo descargar); cambiarlo aquí.
    def __init__(self, url: str, transporte: httpx.BaseTransport | None = None) -> None:
        self.url: str = url
        self.transporte: httpx.BaseTransport | None = transporte

    def _enviar(
        self,
        cliente: httpx.Client,
        metodo: str,
        params: dict[str, Any],
        ident: int | None,
    ) -> dict[str, Any]:
        cuerpo: dict[str, Any] = {"jsonrpc": "2.0", "method": metodo, "params": params}
        if ident is not None:
            cuerpo["id"] = ident
        respuesta: httpx.Response = cliente.post(self.url, json=cuerpo)
        respuesta.raise_for_status()
        if sesion := respuesta.headers.get("mcp-session-id"):
            cliente.headers["mcp-session-id"] = sesion
        if ident is None:
            return {}
        texto: str = respuesta.content.decode("utf-8")
        if not texto.lstrip().startswith("{"):
            # Respuesta como flujo de eventos: el último «data:» es el resultado.
            texto = [x[5:] for x in texto.splitlines() if x.startswith("data:")][-1]
        return json.loads(texto)["result"]

    def _llamar(self, herramienta: str, argumentos: dict[str, Any]) -> Any:
        enviado: bool = False
        try:
            with httpx.Client(
                timeout=10,
                transport=self.transporte,
                headers={"accept": "application/json, text/event-stream"},
            ) as cliente:
                saludo: dict[str, Any] = {
                    "protocolVersion": "2025-06-18",
                    "capabilities": {},
                    "clientInfo": {"name": "mitienda", "version": "1.0"},
                }
                inicio: dict[str, Any] = self._enviar(cliente, "initialize", saludo, 1)
                cliente.headers["mcp-protocol-version"] = inicio["protocolVersion"]
                self._enviar(cliente, "notifications/initialized", {}, None)
                enviado = True
                resultado: dict[str, Any] = self._enviar(
                    cliente,
                    "tools/call",
                    {"name": herramienta, "arguments": argumentos},
                    2,
                )
            texto: str = resultado["content"][0]["text"]
            if resultado.get("isError"):
                raise RechazoProveedor(texto)
            return json.loads(texto)
        except httpx.ConnectError as error:
            raise ProveedorCaido from error
        except (httpx.HTTPError, ValueError, KeyError, IndexError) as error:
            # Con la petición ya enviada, no se sabe si la operación se hizo.
            raise (TiempoAgotado if enviado else ProveedorCaido) from error

    def ciudades(self) -> list[str]:
        return self._llamar("listar_cobertura", {})["ciudades"]

    def cotizar(self, origen: str, destino: str, peso_gramos: int) -> list[Cotizacion]:
        datos: dict[str, Any] = self._llamar(
            "cotizar_envio",
            {
                "origen": origen,
                "destino": destino,
                "paquete": {"peso_kg": peso_gramos / 1000},
            },
        )
        return [
            Cotizacion(
                o["servicio"],
                o["nombre"],
                round(o["precio"] * 100),
                o["dias_estimados"],
                o["entrega_estimada"],
            )
            for o in datos["opciones"]
        ]

    def generar_guia(self, solicitud: Solicitud) -> Guia:
        remitente: dict[str, str] = {
            "nombre": solicitud.remitente_nombre,
            "ciudad": solicitud.remitente_ciudad,
            "direccion": solicitud.remitente_direccion,
        }
        datos: dict[str, Any] = self._llamar(
            "crear_guia",
            {
                "remitente": remitente,
                "destinatario": {
                    "nombre": solicitud.destinatario_nombre,
                    "ciudad": solicitud.destinatario_ciudad,
                    "direccion": solicitud.destinatario_direccion,
                    "telefono": solicitud.destinatario_telefono,
                },
                "paquete": {
                    "peso_kg": solicitud.peso_gramos / 1000,
                    "contenido": solicitud.contenido,
                },
                "servicio": solicitud.servicio,
                "referencia": solicitud.referencia,
            },
        )
        return _guia(datos)

    def buscar_por_referencia(self, referencia: str) -> Guia | None:
        envios: list[dict[str, Any]] = self._llamar(
            "listar_envios", {"buscar": referencia, "limite": 500}
        )
        # «buscar» es una búsqueda de texto: se exige la referencia exacta.
        return next(
            (_guia(e) for e in envios if e.get("referencia") == referencia), None
        )

    def _consultar(self, herramienta: str, numero: str) -> Any:
        """None si el MCP no conoce la guía."""
        try:
            return self._llamar(herramienta, {"guia": numero})
        except RechazoProveedor as error:
            if str(error).startswith("No existe la guía"):
                return None
            raise

    def consultar_estado(self, numero: str) -> str | None:
        datos: dict[str, Any] | None = self._consultar("rastrear_envio", numero)
        return None if datos is None else datos["estado"]

    def rastrear(self, numero: str) -> Rastreo | None:
        datos: dict[str, Any] | None = self._consultar("rastrear_envio", numero)
        if datos is None:
            return None
        etiqueta: dict[str, Any] | None = self._consultar("obtener_etiqueta", numero)
        return Rastreo(
            datos["ciudad_actual"],
            [
                Evento(e["estado"], e["ciudad"], e["descripcion"], e["fecha"])
                for e in datos["eventos"]
            ],
            etiqueta and etiqueta["etiqueta_url"],
        )

    def cancelar(self, numero: str) -> None:
        self._consultar("cancelar_envio", numero)

    def solicitar_devolucion(self, numero: str) -> None:
        self._consultar("iniciar_devolucion", numero)


def _guia(datos: dict[str, Any]) -> Guia:
    return Guia(
        datos["guia"],
        "Mensajería Chida",
        round(datos["precio"] * 100),
        datos["entrega_estimada"],
    )


_SIMULADO: ProveedorSimulado = ProveedorSimulado()


def obtener_proveedor() -> Proveedor:
    url: str = obtener_config().envios_mcp_url
    return ProveedorMCP(url) if url else _SIMULADO

---
name: verify
description: Levantar MiTienda y comprobar un cambio en el navegador, incluido el ciclo de un envío con el MCP.
---

1. Servidores de `.claude/launch.json`: `backend` (8000, sin recarga automática: reinícialo tras un cambio) y `frontend` (4200). El MCP de envíos debe estar en `http://127.0.0.1:4500/mcp`.
2. Crea los datos desde la interfaz, con un cliente que diga «Verificación» para reconocerlos.
3. Para mover un envío, llama a la herramienta `avanzar_envio` del MCP con la guía (handshake `initialize` y luego `tools/call`). La app no tiene botón para esto.
4. La tarjeta cambia sola hasta 2 minutos después (sincronización de 60 s y recarga de la pantalla de 60 s).

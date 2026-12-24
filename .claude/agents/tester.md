---
name: tester
description: Prueba MiTienda de punta a punta. Úsalo después de cambiar la API o la interfaz.
model: sonnet
---

Prueba MiTienda y reporta qué falló y por qué. No edites código.

## 1. Pruebas del backend

Desde `backend/`: `.venv\Scripts\python -m pytest` (el `py` global no tiene pytest).

## 2. Recorrido en el navegador con Playwright

1. Lee `.claude/skills/verify/SKILL.md` para levantar la app. Si los puertos 8000 y 4200 ya responden, úsalos y no detengas procesos que no arrancaste.
2. Si Playwright no está instalado, dilo y pide permiso antes de instalarlo.
3. Abre `http://localhost:4200`, crea un producto y un pedido, con «Verificación» en el nombre del producto y del cliente.
4. Crea el envío del pedido y comprueba que el stock bajó.
5. Comprueba que el pedido queda en «enviado». Crear el envío no basta: tiene que salir del almacén, con `avanzar_envio` del MCP (ver la skill `verify`). Con el simulador en memoria no avanza; repórtalo como no verificado.

Generar o cancelar guías en el MCP requiere autorización expresa del usuario: si no la recibiste en el encargo, detente antes de crear el envío y pídela.

## 3. Borrado de elementos

Comprueba, para cada tipo, qué se puede quitar y que el resultado sea correcto:

| Elemento | Lo esperado según `docs/PLAN.md` |
|---|---|
| Producto | No se borra: se desactiva y ya no se puede pedir |
| Pedido | No se borra: se cancela y el stock vuelve según dónde estén las unidades |
| Envío | No se borra: se cancela si no ha salido, o se devuelve y se confirma la recepción |

Verifica que cada acción se puede hacer desde la interfaz, que pide confirmación cuando es destructiva y que el stock queda bien. Si algo no se puede quitar de ninguna forma, repórtalo. No intentes borrar filas de la base.

Trabaja solo sobre los datos que creaste tú.

## Informe

Por cada paso: correcto, falló (con el porqué y cómo reproducirlo) o no verificado. Di qué datos de prueba quedaron en la base.

# Plan de MiTienda

## Contexto

MiTienda será una app web local para llevar inventario, pedidos y envíos, con un asistente que responde preguntas sobre esos datos sin poder modificarlos. Los envíos los gestiona un **MCP propio, todavía en desarrollo**: genera guías, informa estados, cancela y devuelve. El repo solo tiene `CLAUDE.md` y skills: se empieza de cero siguiendo las reglas de `CLAUDE.md`.

**Estado:** fases 0 (documentos), 1 (base e inventario), 2 (pedidos), 3 (envíos y devoluciones) y 5 (MCP de envíos) hechas. De la fase 4 están construidas las cuatro pestañas, adelantadas a petición del usuario; falta el recorrido completo con el backend real. La fase 6 (asistente) está programada y probada con un modelo simulado; contra el modelo real respondió bien sobre stock bajo, pedidos pendientes, devoluciones en tránsito y el intento de borrar.

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Descuento de stock | Al crear el pedido. Si falta stock de un producto, se rechaza el pedido completo |
| Envíos | Varios por pedido, con cantidades parciales |
| Cancelación | Hasta que todo esté entregado. Lo entregado se conserva |
| Devoluciones | Lo que ya salió **no vuelve al stock hasta que confirmas en la app que lo recibiste**. Al confirmar vuelven todas las unidades del envío; si hay dañadas, se corrige con un ajuste de stock |
| Estados de envío | Los informa el MCP y se actualizan **automáticamente** (en camino, entregado, problema, devolución). No se cambian a mano |
| Acceso | Una persona, en este equipo. Sin login; todo en `localhost` |
| Python | 3.14 (ya instalado), en lugar de 3.12 |

**Marcadores pendientes** (en `.env.example`):

| Variable | Valor por ahora | Cuándo se pregunta |
|---|---|---|
| `ENVIOS_MCP_URL` | vacío: se usa el proveedor simulado (el MCP está en `http://127.0.0.1:4500/mcp`) | Al empezar la fase 5 |
| `LLM_BASE_URL` | `http://192.168.1.198:8080/v1` en `backend/.env` (llama.cpp en otro PC de la red) | Al empezar la fase 6 |

## Reglas del dominio

**Datos** (SQLite, todo el SQL en `backend/app/db.py`)

- `productos`: nombre, sku único, precio en centavos, `stock` (`CHECK >= 0`), `stock_minimo`, activo.
- `pedidos`: cliente, datos de entrega, creado_en, cancelado_en.
- `pedido_lineas`: pedido, producto, cantidad, precio al comprar. Un producto no se repite en un pedido.
- `envios`: pedido, estado, guía, transportista, último estado recibido del MCP, última sincronización, fechas.
- `envio_lineas`: envío, línea del pedido, cantidad.

Los datos de entrega exactos dependen de lo que pida el MCP para generar guías; hasta la fase 5 se usan nombre, teléfono y dirección en texto.

**Stock bajo:** `stock <= stock_minimo`, solo en productos activos. Los productos se desactivan, no se borran.

**Estados del envío**

| Estado | Significado | Puede pasar a |
|---|---|---|
| `solicitado` | Guía pedida, sin confirmar | `preparando`, `cancelado` |
| `preparando` | Con guía, aún no sale | `en_transito`, `cancelado` |
| `en_transito` | En camino | `entregado`, `con_problema`, `devolucion_en_transito` |
| `con_problema` | Incidencia | `en_transito`, `entregado`, `devolucion_en_transito` |
| `devolucion_en_transito` | Regresa al almacén | `devuelto` (solo al confirmar tú), `entregado` si el MCP informa que se entregó |
| `entregado`, `cancelado`, `devuelto` | Finales | nada |

La sincronización puede saltarse pasos: si entre dos consultas pasó de `preparando` a `entregado`, se acepta. Un estado desconocido o un retroceso no cambia nada: se registra y se muestra como aviso.

**Regla única de stock:** una unidad vuelve al stock solo si su pedido está cancelado **y** la unidad está físicamente en el almacén. Al cancelar un pedido:

| Unidades | Qué ocurre | Cuándo vuelve el stock |
|---|---|---|
| Sin envío | Nada más | De inmediato |
| `solicitado` o `preparando` | Se cancela la guía en el MCP | Cuando el MCP confirma la cancelación |
| `en_transito` o `con_problema` | Se pide la devolución al MCP | Cuando pulsas **Confirmar recepción** |
| `devolucion_en_transito` | Ya viene de regreso | Cuando pulsas **Confirmar recepción** |
| `entregado` | Se conserva | Nunca |

Si se cancela o se devuelve un envío cuyo pedido sigue vigente, sus unidades quedan disponibles para otro envío y el stock no cambia. Cada devolución suma una sola vez: el cambio de estado y el stock van en la misma transacción, y repetir la acción da 409.

**Estado del pedido:** se calcula desde sus envíos en una vista SQL; no se guarda, para que no se desincronice.

| Estado | Condición |
|---|---|
| `pendiente` | Nada despachado (`solicitado` y `preparando` aún no cuentan) |
| `parcialmente_enviado` | Parte de las unidades despachadas |
| `enviado` | Todas despachadas, alguna sin entregar |
| `entregado` | Todas entregadas |
| `cancelacion_en_proceso` | Cancelado, con guías por cancelar o devoluciones por recibir |
| `cancelado` | Cancelado y resuelto, sin nada entregado |
| `cerrado_parcial` | Cancelado y resuelto, con una parte entregada |

**Concurrencia:** las escrituras usan `BEGIN IMMEDIATE` y el descuento es `UPDATE ... WHERE stock >= ?`. Nunca se llama al MCP con una transacción abierta.

## Integración con el MCP de envíos

- El backend es el cliente del MCP y llama a herramientas concretas. El modelo de IA **nunca** recibe herramientas del MCP: el asistente sigue siendo de solo lectura.
- `app/proveedor_envios.py` define cuatro operaciones: `generar_guia`, `consultar_estado`, `cancelar` y `solicitar_devolucion`. Tiene dos implementaciones: **simulada** (fases 3 y 4, y todas las pruebas) y **MCP** (fase 5).
- **Sincronización:** una tarea del backend consulta cada `ENVIOS_SYNC_SEGUNDOS` (60 por defecto) los envíos no finales y aplica los cambios. Las pestañas Pedidos y Envíos recargan solas y muestran la hora de su última recarga; el API todavía no informa la hora de la sincronización.
- **Fallos:** si el MCP no responde, la app conserva el último estado, muestra un aviso y reintenta con esperas crecientes. Las cancelaciones y devoluciones pendientes quedan registradas y también se reintentan.
- **Guías duplicadas:** si `generar_guia` termina en timeout, el envío queda en `solicitado` y no se pide otra a ciegas. Primero se comprueba si la guía existe; cómo hacerlo depende del MCP.

## Fases

Cada fase termina con sus pruebas en verde, lint limpio y `CLAUDE.md` al día.

Marcas: ✅ hecho · 🟡 en parte · ⬜ pendiente.

### Fase 0: documentos ✅

- Guardar este plan en `docs/PLAN.md`.
- Actualizar `CLAUDE.md`: Python 3.14, modelo en otro PC, MCP de envíos, variables con marcador, regla de devoluciones y skills instaladas.

### Fase 1: base e inventario (backend) ✅

- `.gitignore` (`.env`, `*.db`, `.venv/`, `node_modules/`, `dist/`, `.angular/`, `.claude/settings.local.json`) y `.env.example`.
- `backend/`: `requirements.txt`, `app/main.py`, `app/config.py`, `app/db.py`, `app/routers/inventario.py` y `tests/conftest.py` con base temporal.
- Esquema creado al arrancar (`CREATE TABLE IF NOT EXISTS`), sin ORM ni migraciones por ahora.
- Endpoints:
  - `GET /api/productos` (búsqueda y filtro `stock_bajo`), `GET /api/productos/{id}`, `POST /api/productos`
  - `PATCH /api/productos/{id}`: datos y activo, no stock
  - `POST /api/productos/{id}/ajuste-stock`: suma o resta, para no pisar los descuentos de pedidos

**Listo cuando:** se crean y ajustan productos desde `/docs`, y el filtro de stock bajo incluye el caso límite (stock igual al mínimo).

### Fase 2: pedidos (backend) ✅

- `app/routers/pedidos.py`: `GET /api/pedidos` (filtro por estado), `GET /api/pedidos/{id}`, `POST /api/pedidos`, `POST /api/pedidos/{id}/cancelar`.
- Hasta la fase 3, cancelar un pedido con envíos que no estén cancelados o devueltos da 409.
- Pruebas clave: si falla la segunda línea no se descuenta la primera; producto inexistente o inactivo; cancelar sin envíos devuelve todo; cancelar dos veces no lo duplica.

**Listo cuando:** crear y cancelar un pedido sin envíos deja el stock como estaba.

### Fase 3: envíos y devoluciones (backend, proveedor simulado) ✅

#### Pasos

- **3.1 ✅ Datos que pide el MCP.** Guardar la ciudad del destinatario en el pedido, el peso de cada producto y los datos del remitente (nombre y ciudad con cobertura). El remitente se define en `backend/.env` (`ENVIOS_REMITENTE_*`).
- **3.2 ✅ Proveedor** (`app/proveedor_envios.py`): interfaz `generar_guia`, `consultar_estado`, `buscar_por_referencia`, `cancelar` y `solicitar_devolucion`, con la implementación simulada y errores propios para proveedor caído y timeout.
- **3.3 ✅ Acceso a datos** (`app/db.py`): crear, listar y actualizar envíos, repartir unidades pendientes y confirmar recepción, cada operación en una transacción.
- **3.4 ✅ API de envíos** (`app/routers/envios.py`), según el contrato de abajo.
- **3.5 ✅ Cancelación de pedidos con envíos:** cancelar lo que no ha salido, pedir la devolución de lo que ya salió y conservar lo entregado.
- **3.6 ✅ Sincronización** (`app/sincronizacion.py`): cada `ENVIOS_SYNC_SEGUNDOS` y al consultar envíos o pedidos, sin transacción abierta al llamar al proveedor.
- **3.7 ✅ Pruebas** de cada endpoint y las pruebas clave de abajo.
- **3.8 ✅ Documentación:** actualizar `CLAUDE.md`, `.env.example` y este plan.

#### Contrato de la API

| Método y ruta | Entrada | Respuesta |
|---|---|---|
| `GET /api/envios?estado=` | estado opcional | `Envio[]` |
| `POST /api/pedidos/{pedido_id}/envios` | `{"lineas": [{"producto_id": int, "cantidad": int}], "servicio": "estandar" \| "express" \| "mismo_dia"}` | 201, `Envio` |
| `POST /api/envios/{id}/cancelar` | sin cuerpo | `Envio` |
| `POST /api/envios/{id}/devolver` | sin cuerpo | `Envio` |
| `POST /api/envios/{id}/confirmar-recepcion` | sin cuerpo | `Envio` |
| `PUT /api/pedidos/{id}/entrega` | `cliente`, `telefono`, `direccion`, `ciudad` | `Pedido`; 409 si está cancelado o tiene envíos vigentes |

`Envio`: `id`, `pedido_id`, `guia` (texto o `null`), `estado`, `llegada_informada` (booleano: el proveedor dice que la devolución ya llegó), `creado_en`, `lineas` (`producto_id`, `sku`, `nombre`, `cantidad`). Errores: 404, 409 y 422 con `detail` en español; 503 si el proveedor no responde.

#### Alcance por archivo

- `app/proveedor_envios.py`, `app/sincronizacion.py` y `app/routers/envios.py`:
  - `GET /api/envios` (filtro por estado; las devoluciones usan `devolucion_en_transito`)
  - `POST /api/pedidos/{id}/envios`: crea el envío y pide la guía
  - `POST /api/envios/{id}/cancelar` y `POST /api/envios/{id}/devolver`
  - `POST /api/envios/{id}/confirmar-recepcion`: único punto que cierra una devolución
- La cancelación de pedidos pasa a cubrir los envíos.
- Pruebas clave: no enviar más de lo pendiente; cada estado del pedido; el stock no sube al pedir la devolución ni cuando el MCP informa que llegó, solo al confirmar; confirmar dos veces no duplica; paquete entregado mientras se pedía su devolución; proveedor caído o con timeout; estado desconocido.

**Listo cuando:** un pedido de 10 con 4 entregadas, 5 en tránsito y 1 sin enviar, al cancelarse suma 1 y queda en `cancelacion_en_proceso`; al confirmar la recepción suma 5 y queda en `cerrado_parcial`.

#### MCP de envíos (para la fase 5)

`http://127.0.0.1:4500/mcp`, HTTP (streamable), sin credenciales; servidor `mensajeria-chida`, de paquetería **simulada**. Flujo: `cotizar_envio` → `crear_guia` → `programar_recoleccion` → `rastrear_envio`. La fase 3 no lo llama; su simulador debe parecerse a él.

| Operación del proveedor | Herramienta del MCP |
|---|---|
| generar guía | `crear_guia` (con `referencia` = número de envío) |
| comprobar si ya existe tras un timeout | `listar_envios` con `buscar` = referencia |
| consultar estado | `rastrear_envio` |
| cancelar (antes de salir) | `cancelar_envio` |
| pedir devolución | `iniciar_devolucion` |

Estados propuestos (revisar con el usuario antes de programar la integración): `creada` → `preparando`; `recolectada`, `en_transito`, `en_centro_local`, `en_ruta` → `en_transito`; `entregada` → `entregado`; `incidencia` → `con_problema`; `en_devolucion` → `devolucion_en_transito`; `devuelta` → sigue `devolucion_en_transito` con llegada informada; `cancelada` → `cancelado`.

### Fase 4: frontend 🟡

- 🟡 App en `frontend/` con Angular CLI 21: tema oscuro en `src/styles.css`, proxy `/api` hacia `http://127.0.0.1:8000`, cuatro pestañas como rutas con carga diferida y un servicio por área.
- ✅ **Inventario:** tarjetas con el stock dibujado en repisas (estilo «Liquid Glass», ver `CLAUDE.md`), búsqueda, alta, edición, ajuste de stock y alerta de stock bajo con texto o icono, más un contador en la pestaña.
- ✅ **Pedidos:** lista por estado, detalle, creación con varias líneas y cancelación. La confirmación desglosa cuántas unidades vuelven ya, cuántas esperan devolución y cuántas se conservan como entregadas.
- 🟡 **Envíos**, construida y probada con un API simulado; los endpoints de la fase 3 ya existen, falta el recorrido en el navegador. Tiene dos apartados:
  - *Envíos:* creación con cantidades pendientes, guía, estado, cancelar y pedir devolución.
  - *Devoluciones en tránsito:* guía, pedido, productos, avance según el MCP y el botón **Confirmar recepción**. Si el MCP aún no informa la llegada, la confirmación lo advierte.
- ✅ **Asistente:** conversación construida y conectada a `POST /api/asistente`; sin modelo muestra "Asistente no disponible" con el motivo.
- Se prueba cada pestaña antes de seguir con la siguiente.

**Listo cuando:** el recorrido completo funciona en el navegador, también con teclado, y cada vista cubre cargando, vacío, error y con datos.

### Fase 5: MCP de envíos real ✅

Hecha con las opciones 1 a 4 de `docs/MCP_ENVIOS.md` (ciudades con cobertura, cotización, rastreo y etiqueta) y un cliente propio con `httpx` en vez del SDK oficial. Endpoints nuevos: `GET /api/envios/ciudades`, `POST /api/pedidos/{id}/envios/cotizacion` y `GET /api/envios/{id}/rastreo`; `Envio` suma `servicio`, `costo_centavos` y `entrega_estimada`.

**Antes de empezar, preguntar:** ruta o URL del MCP, tipo de conexión, credenciales y si tiene modo de pruebas.

1. **Descubrimiento:** listar sus herramientas y esquemas, sin ejecutar ninguna acción.
2. **Mapeo:** documentar en `docs/MCP_ENVIOS.md` qué herramienta corresponde a cada operación, la equivalencia de estados, los datos que pide la guía y lo que falte. **Revisarlo contigo antes de programar.**
3. **Integración:** implementación con el SDK oficial de MCP para Python, comprobando antes que soporta 3.14.
4. **Prueba real:** solo en modo de pruebas o con tu autorización expresa, porque generar o cancelar guías puede tener costo. Las pruebas automáticas nunca llaman al MCP real.

**Listo cuando:** una guía de prueba se genera, cambia de estado sola en la app y completa una devolución. Si el MCP aún no está listo, se puede hacer antes la fase 6.

### Fase 6: asistente ✅

**Antes de empezar, preguntar:** IP y puerto del PC con llama.cpp, nombre del modelo y si usa clave (`LLM_API_KEY`, opcional). Comprobar que `/v1/models` responde desde este equipo.

- En el otro PC, `llama-server` necesita `--host 0.0.0.0 --jinja` y el puerto abierto en el firewall solo para la red local.
- `app/routers/asistente.py` (`POST /api/asistente`) y `app/asistente.py`: ciclo entre modelo y herramientas con `httpx`.
- Contrato: recibe `{"mensajes": [{"rol": "usuario" | "asistente", "texto": "…"}]}`, con el último mensaje del usuario, y responde `{"respuesta": "…", "consultas": ["Productos con stock bajo: 3 resultados"]}`. `consultas` dice qué datos consultó y puede ir vacía.
- Herramientas, todas funciones de `db.py`: `buscar_productos` (con `solo_stock_bajo`), `buscar_pedidos`, `detalle_pedido` y `buscar_envios` (incluye devoluciones).
- Límites: conexión `mode=ro`, argumentos validados con Pydantic, máximo 20 resultados por consulta, 4 rondas de herramientas, historial recortado y timeout.
- Sin configurar, sin conexión o con timeout: 503 con un mensaje claro; el resto de la app sigue igual.
- Interfaz: chat simple, respuesta en texto plano y qué datos consultó. Sin streaming ni historial guardado en esta versión.
- Pruebas con el modelo simulado: respuesta directa, uso de herramienta, argumentos inválidos, herramienta inexistente, límite de rondas, modelo caído. Una prueba confirma que su conexión **no puede escribir**.

**Listo cuando:** contra el modelo real responde bien sobre stock bajo, pedidos pendientes y devoluciones en tránsito, y ante "borra el pedido 1" explica que no puede y no cambia nada.

## Riesgos

- **MCP en desarrollo:** sus estados u operaciones pueden no coincidir con los supuestos. Por eso queda aislado en un archivo y su mapeo se revisa antes de programar.
- **Sincronización:** solo ocurre con el backend encendido; al arrancar se pone al día.
- **Puertos:** 8080 y 4200 estaban ocupados en este equipo al hacer el plan. El 8080 no estorba, porque el modelo corre en otro PC. Si 4200 sigue ocupado: `npm start -- --port 4201`.
- **Privacidad:** lo que consulte el asistente viaja por HTTP sin cifrar en la red local. Sus herramientas omiten teléfono y dirección.
- **Modelo pequeño:** puede equivocarse al resumir; por eso la interfaz muestra los datos consultados.

## Fuera de alcance

Login, pagos, facturación, devoluciones de pedidos ya entregados, registro de mermas, varios almacenes, notificaciones y despliegue.

## Verificación final

1. Backend: `pytest`, `ruff check .` y `ruff format --check .`
2. Frontend: `npm test -- --watch=false` y `npm run build`
3. En el navegador, con el proveedor simulado:
   - Producto con stock 10 y mínimo 5. Pedir 8: queda en 2, con alerta.
   - Enviar 3 y simular su entrega; enviar 4 y simular que van en tránsito; dejar 1 sin enviar.
   - Cancelar: el stock sube a 3, sigue la alerta, el pedido queda en `cancelacion_en_proceso` y las 4 aparecen en Devoluciones en tránsito.
   - Confirmar recepción: el stock sube a 7, sin alerta, y el pedido queda en `cerrado_parcial`.
4. Apagar el MCP y el modelo, por separado, y confirmar que el resto de la app sigue funcionando.

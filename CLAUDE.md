# CLAUDE.md

Guía para Claude Code (claude.ai/code) al trabajar en este repositorio.

## Proyecto

MiTienda es una app web de inventario, pedidos y envíos con un asistente de IA que responde preguntas sobre esos datos.

- `backend/`: API con Python 3.14 y FastAPI. Base de datos SQLite por ahora.
- `frontend/`: Angular (CLI 21), sin zone.js, con pruebas en Vitest. Las siete pestañas están construidas (Inventario, Pedidos, Envíos, Proveedores, Sucursales, Personal y Asistente); Envíos y Asistente ya tienen sus endpoints.
- Proveedores: lista de proveedores de productos (nombre, teléfono y productos que surte), con `/api/proveedores` y la tabla `proveedor_productos`. No es el proveedor de envíos del MCP (`proveedor_envios.py`). El Asistente puede buscarlos con `buscar_proveedores`, sin teléfono.
- Sucursales: nombre, teléfono, encargado, horario y productos que vende (`/api/sucursales`, tabla `sucursal_productos`). El Asistente las busca con `buscar_sucursales`, sin teléfono.
- Personal: nombre, edad (14 a 100), puesto y antigüedad en años (0 a 80) (`/api/personal`, tabla `personal`). El Asistente lo busca con `buscar_personal`, sin edad.
- Asistente: modelo local Gemma 4 E4B (`gemma-4-E4B-it-Q4_K_M`) servido por llama.cpp **en otro PC de la red local**, con API compatible con OpenAI.
- Envíos: los gestiona un MCP propio de paquetería simulada (`http://127.0.0.1:4500/mcp`); el backend lo consulta con `httpx`.
- Uso personal en un solo equipo: sin login, y la app solo escucha en `localhost`.

**Estado:** fases 1, 2, 3, 5 y 6 hechas (inventario, pedidos y envíos contra el MCP, ver `docs/MCP_ENVIOS.md`) y, de la fase 4, las cuatro pestañas, a falta del recorrido completo. Con `ENVIOS_MCP_URL` vacío se usa un simulador en memoria cuyos envíos no avanzan solos. Sin `LLM_BASE_URL` o sin modelo, el asistente responde 503 y muestra «Asistente no disponible». Las fases y las reglas completas del dominio están en `docs/PLAN.md`.

El modelo está en `http://192.168.1.198:8080/v1`; la dirección se configura en `backend/.env` (`LLM_BASE_URL`).

## Comandos (PowerShell)

Backend, desde `backend/`:

```powershell
py -3.14 -m venv .venv                                  # solo la primera vez
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m app.datos_ejemplo               # datos ficticios, solo en una base vacía
.venv\Scripts\python -m uvicorn app.main:app --reload   # http://localhost:8000, documentación en /docs
.venv\Scripts\python -m pytest                          # todas las pruebas
.venv\Scripts\python -m pytest tests/test_pedidos.py::test_crear_pedido   # una sola
.venv\Scripts\python -m ruff check .                    # lint
.venv\Scripts\python -m ruff format .                   # formato
```

Frontend, desde `frontend/`:

```powershell
npm install
npm start                                               # http://localhost:4200, necesita el backend en el 8000
npm start -- --port 4201                                # si el 4200 está ocupado
npm test -- --watch=false                               # todas las pruebas
npm test -- --watch=false --include="**/inventario.spec.ts"   # un solo archivo
npm run build
```

Modelo, en el otro PC (`--jinja` habilita las llamadas a herramientas; `--host 0.0.0.0` lo expone a la red, así que abre el puerto en el firewall solo para la red local):

```powershell
llama-server -m <ruta-al-modelo.gguf> --host 0.0.0.0 --port 8080 --jinja
```

## Reglas

- **Español** en la interfaz, los mensajes de error, la documentación, los commits y los nombres del dominio (`pedido`, `envio`, `producto`). Identificadores sin tildes ni ñ.
- **Cada endpoint con su prueba**, en el mismo cambio: el caso correcto y al menos un error (404, 422, stock insuficiente).
- **El acceso a datos vive en un solo módulo**, `backend/app/db.py`. Ningún otro archivo ejecuta SQL ni abre conexiones. Así, cambiar SQLite por otra base toca un solo lugar.
- **Nunca subir secretos ni `.env` a git.** `.env` va en `.gitignore`; las variables se documentan en `.env.example` con valores ficticios. Tampoco se suben la base `.db`, `.venv/` ni `node_modules/`.
- **Mantén este archivo al día.** Todo cambio de stack, dependencias principales, comandos, estructura, diseño, reglas o skills actualiza `CLAUDE.md` en el mismo cambio. Corrige o borra lo que quede obsoleto, no solo agregues.

## Stock y envíos

- Los datos de entrega de un pedido (cliente, teléfono, dirección y ciudad) solo se editan si no está cancelado ni tiene envíos vigentes.
- El stock se descuenta al crear el pedido. Si falta stock de un producto, se rechaza el pedido completo.
- **Una unidad vuelve al stock solo si su pedido está cancelado y la unidad está en el almacén.** Al cancelar, lo que ya salió pasa a `devolucion_en_transito` y no suma stock hasta que el usuario pulsa **Confirmar recepción**, aunque el MCP informe que llegó. Lo entregado se conserva.
- El estado del pedido se calcula desde sus envíos en la vista `pedidos_con_estado`, que se recrea al arrancar; no se guarda.
- Los estados de envío llegan del MCP por sincronización, automática cada `ENVIOS_SYNC_SEGUNDOS` y también al consultar envíos o pedidos (así refrescar la pantalla los pone al día); no se editan a mano.
- Solo el backend habla con el MCP, y solo desde `backend/app/proveedor_envios.py`. Nunca lo llames con una transacción de SQLite abierta.
- Si se agota el tiempo al generar una guía, comprueba si existe antes de pedir otra.
- Las pruebas usan el proveedor simulado. Generar o cancelar guías reales requiere autorización expresa del usuario.

## Asistente de IA

- El ciclo y las herramientas están en `backend/app/asistente.py`; el endpoint es `POST /api/asistente`.
- Nunca recibe herramientas del MCP de envíos.
- Lo que ve el modelo no incluye teléfono ni dirección.
- **Solo lee datos.** Usa una conexión SQLite abierta en modo solo lectura (`mode=ro`), no solo una instrucción en el prompt. No se le dan herramientas que creen, editen o borren.
- Consulta los datos mediante funciones concretas de `db.py` (por ejemplo, `buscar_productos`), nunca con SQL escrito por el modelo.
- El navegador habla con el backend, y solo el backend habla con el modelo. La URL se configura en `LLM_BASE_URL`.
- Es un modelo pequeño: prompts cortos, pocas herramientas y resultados acotados. Valida los argumentos que devuelve antes de usarlos.
- Si el modelo no responde, el asistente muestra un aviso claro y el resto de la app sigue funcionando. Toda llamada lleva timeout.
- Las pruebas simulan el modelo; no dependen de que llama.cpp esté corriendo.

## Buenas prácticas: Python

- Tipos en todas las funciones, con sintaxis moderna (`str | None`, `list[int]`).
- Modelos Pydantic separados para entrada y salida; declara el tipo de respuesta de cada endpoint.
- Un `APIRouter` por área (inventario, pedidos, envíos, proveedores, sucursales, personal, asistente). Los endpoints quedan delgados: validan, llaman a una función y responden.
- `def` para endpoints que usan `sqlite3`, que es bloqueante; `async def` solo para E/S asíncrona, como la llamada al modelo con `httpx`.
- Conexión a la base y configuración mediante `Depends`, para poder reemplazarlas en las pruebas. Cada prueba usa una base temporal.
- SQL siempre con parámetros (`?`), nunca con f-strings. Activa `PRAGMA foreign_keys = ON` en cada conexión.
- Las operaciones de varios pasos, como crear un pedido y descontar stock, van en una sola transacción.
- Dinero en centavos enteros, nunca `float`. Fechas en UTC.
- Captura excepciones específicas; usa `HTTPException` para errores de la API y `logging` en vez de `print`.

## Buenas prácticas: Angular

- Componentes standalone, sin NgModules, con `ChangeDetectionStrategy.OnPush`.
- Estado con `signal()` y `computed()`; evita `effect()` para derivar estado. Usa `input()` y `output()` en vez de los decoradores.
- `inject()` en vez de inyección por constructor.
- Control de flujo `@if`, `@for` (con `track` por id) y `@switch`, no `*ngIf` ni `*ngFor`.
- Lo que usan varias pestañas vive en `frontend/src/app/compartido/`: modelos y servicios de pedidos y envíos, fechas, errores y diálogo. Lo de una sola pestaña va en su carpeta.
- HTTP solo en servicios, uno por área; los componentes no usan `HttpClient`. Llama a rutas relativas `/api/...` y usa el proxy de desarrollo hacia el puerto 8000.
- TypeScript estricto. Declara siempre el tipo de cada variable, parámetro, propiedad y retorno, aunque se pueda inferir: `const total: number = 0`, `const pedidos: Signal<Pedido[]> = ...`.
- Nunca uses `any`. Si el tipo no se conoce, usa `unknown` y valídalo antes de usarlo.
- Interfaces para las respuestas del API.
- Formularios reactivos tipados. Rutas con carga diferida (`loadComponent`).
- RxJS para flujos asíncronos; cierra las suscripciones manuales con `takeUntilDestroyed()`.
- Toda vista que carga datos contempla cuatro estados: cargando, vacío, error y con datos.

## Diseño

Tema oscuro, estilo «Liquid Glass»: superficies translúcidas con desenfoque, borde fino, brillo y formas redondeadas sobre un fondo con luz difusa, y tipografía Nunito, instalada con npm (`@fontsource-variable/nunito`) para no depender de internet. La referencia visual es la propia app; `docs/diseno-suave.html` es el estilo anterior y ya no aplica.

- Toda superficie usa la clase global `.vidrio` (`.vidrio.fuerte` para diálogos y avisos), definida con sus tokens (`--vidrio*`, `--control*`) en `frontend/src/styles.css`; los componentes no declaran fondos propios de tarjeta.
- Lo común a varias pestañas (`.cabecera`, `.resumen`, `.barra`, `.filtros`, `.mensaje`, `.esqueleto`, `.aviso`, `.estado`, `.boton.principal`, `.boton.peligro`) también es global en `styles.css`: no lo repitas en los componentes.
- Al pasar el ratón sobre un control, su texto usa `--texto` o `--acento`: los tonos suaves no llegan al contraste AA sobre `--control-hover`.
- **Vale para todas las pestañas y funciones nuevas** (Pedidos, Envíos, Asistente), no solo para Inventario.
- Los diálogos son translúcidos: se tiene que ver la página detrás. Usan el componente `compartido/dialogo.ts` (`.vidrio.fuerte` sobre el fondo `--velo`); la opacidad sale solo de `--vidrio-fuerte` y `--velo`, sin fondos propios en cada diálogo.
- Sin `backdrop-filter`, las superficies pasan a ser opacas. `prefers-reduced-transparency` se ignora a propósito: el usuario quiere ver el efecto aunque Windows tenga apagada la transparencia.

Los colores se definen una sola vez como variables CSS en `frontend/src/styles.css`; los componentes usan las variables, nunca el valor hexadecimal.

```css
:root {
  --fondo: #0f1220;
  --acento: #33e6ff;
  --alerta: #ff5a6e;
}
```

El mismo archivo define los tonos derivados (superficies, textos, repisas). Para texto rojo sobre fondo oscuro usa `--alerta-texto`.

- **Acento:** acciones principales, enlaces, foco y elemento activo. Una sola acción principal por vista.
- **Alerta:** solo errores, stock bajo, envíos con problemas y acciones destructivas. Nunca como decoración.
- Sobre botones de acento o alerta, el texto usa `--fondo`; el blanco no contrasta lo suficiente.
- El color nunca es la única señal: acompáñalo con texto o icono.
- Contraste mínimo WCAG AA, foco visible y uso completo con teclado.

## Hooks de Claude Code

Están en `.claude/settings.json`. Solo afectan a Claude Code, no a lo que se haga a mano o desde otra terminal.

- **Formato:** tras cada `Write` o `Edit` de un `.py` de `backend/`, ejecuta `ruff format` en todo `backend/`. Usa el ruff de `backend/.venv`.
- **Protección de la base:** `.claude/hooks/proteger_db.py` bloquea los comandos que eliminarían, moverían o reemplazarían `backend/mitienda.db`, también los indirectos (`rm *.db`, borrar `backend/`, `git clean -x`). Si bloquea algo, no lo rodees: pide al usuario que lo haga. Sus pruebas están en `backend/tests/test_hook_proteger_db.py`.

## Agentes

- `tester` (`.claude/agents/tester.md`): pytest, recorrido en el navegador con Playwright (aún sin instalar) y comprobación de bajas y cancelaciones. No edita código.

## Servidores MCP de desarrollo

`.mcp.json` configura `angular-cli` (`npx -y @angular/cli mcp`), con documentación y buenas prácticas de Angular para Claude Code. No tiene relación con el MCP de envíos.

## Skills de agente

Las skills de terceros se instalan con `npx skills` y quedan fijadas en `skills-lock.json`. No edites sus archivos a mano; se actualizan con `npx skills update`.

Si una skill contradice este archivo, manda este archivo. En particular, la skill `fastapi` prefiere SQLModel, HTTPX2, `uv` y `fastapi dev`; aquí se usan `sqlite3`, `httpx`, `pip` y `uvicorn`.

- `fastapi` (de `fastapi/fastapi`): guía oficial para escribir la API.
- `python-testing-patterns` (de `wshobson/agents`): patrones de pruebas con pytest.
- `find-skills`: busca e instala otras skills.
- Las tres anteriores son copias normales en `.claude/skills/`.
- `verify`: propia del proyecto; cómo levantar la app y comprobar un envío en el navegador.
- `nuevo-modulo`: propia del proyecto; agrega una entidad nueva (tabla, API, pruebas, pestaña y herramienta del Asistente). Se invoca como `/nuevo-modulo <nombre>` (`disable-model-invocation`, solo el usuario la dispara).
- `impeccable`: diseño y revisión de la interfaz. Es una copia en `.claude/skills/impeccable`, fuera de `skills-lock.json`.
- `.claude/skills/ponytail` es un enlace simbólico con ruta absoluta a `.agents/skills/ponytail`, así que se rompe si el repo se clona o se mueve. Para repararlo: `npx skills add DietrichGebert/ponytail --skill ponytail`.

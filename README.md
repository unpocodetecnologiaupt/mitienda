# MiTienda

App web de inventario, pedidos y envíos con un asistente de IA que responde preguntas sobre esos datos. Backend en Python con FastAPI y SQLite; frontend en Angular; asistente con un modelo local (Gemma 4 E4B en llama.cpp, en otro equipo de la red).

La guía de uso y las reglas del proyecto están en [`CLAUDE.md`](CLAUDE.md). El plan por fases está en [`docs/PLAN.md`](docs/PLAN.md).

## Origen del proyecto

MiTienda se construyó como práctica del curso **Claude Code**, en sus partes 7 a 11 (práctica A, herramientas fuera del código, avanzado, tabla de terminal frente a Desktop, y costos, seguridad y buenas prácticas). Este README registra qué de ese material se aplicó aquí y qué no.

Leyenda: ✅ aplicado · ◐ aplicado con cambios · ⏳ pendiente · — no aplica a este proyecto

## Parte 7 · Práctica A: construimos MiTienda

| Paso | Qué pedía el curso | Estado en MiTienda |
|---|---|---|
| 0 | Carpeta de proyecto, `claude` en terminal y la sesión de Desktop | ✅ Repositorio en GitHub |
| 1 | Buscar skills y equipar a Claude (`find-skills`, Ponytail) | ◐ `find-skills` y `ponytail` están en `.claude/skills/`. Ponytail es un enlace simbólico que se rompe al clonar; ver `CLAUDE.md` para repararlo |
| 1 | MCP `context7` y `playwright` en `.mcp.json` | — Solo está `angular-cli`. Playwright lo usará el subagente `tester` cuando se instale |
| 2 | `CLAUDE.md` con stack, comandos, reglas y diseño | ✅ `CLAUDE.md`. Es más largo que el ejemplo del curso porque el proyecto tiene más reglas |
| 3 | Especificación en modo Plan, guardada en `docs/PLAN.md` | ✅ `docs/PLAN.md` |
| 4 | Skills para el backend (`fastapi`, `pytest`) | ✅ `fastapi` y `python-testing-patterns` en `.claude/skills/`, fijadas en `skills-lock.json` |
| 5 | Hooks: `ruff format` después de editar y bloqueo de borrar la base | ✅ `.claude/settings.json` y `.claude/hooks/proteger_db.py` |
| 6 | Frontend en Angular, con el MCP `angular-cli` | ✅ `frontend/` y `.mcp.json` |
| 6 | Skill de diseño de interfaz (`frontend-design`) | ◐ Se usó la skill `impeccable` en su lugar, con los colores de `CLAUDE.md` |
| 7 | Asistente con modelo local, URL en `.env` y herramientas de solo lectura | ✅ `backend/app/asistente.py`; `LLM_BASE_URL` en `backend/.env`, que está en `.gitignore` |
| 8 | Subagente `tester` (sin editar código) y `/verify` | ✅ `.claude/agents/tester.md` y `.claude/skills/verify/` |
| 8 | Skill que sabe levantar el proyecto (`/run-skill-generator`) | ◐ Se creó `verify` a mano, no con ese generador |
| 9 | Skill propia `nuevo-modulo`, con `disable-model-invocation` y `$ARGUMENTS` | ✅ `.claude/skills/nuevo-modulo/SKILL.md` |
| 10 | Repositorio en GitHub, sin `.env` ni base de datos subidos | ✅ `.gitignore` incluye `.env` y `*.db` |
| 10 | Auto-fix y auto-merge en el PR | — No configurado. Los PR se revisan y se unen a mano |
| 11 | Revisión con `/code-review`, `/security-review` y `/simplify` antes de unir | ⏳ No se han corrido en este repositorio |

## Parte 8 · Herramientas fuera del código

Remotion para videos, lectura de PDF, investigación con `/deep-research`, presentaciones, computer use, Canva y tareas programadas. Ninguna se usa en MiTienda: el proyecto es una app de inventario, no de contenido.

## Parte 9 · Avanzado: orquestación y agentes en paralelo

| Tema | Estado en MiTienda |
|---|---|
| Subagentes | ✅ `tester` es el único subagente del proyecto. Los agentes `impeccable-*` vienen de la skill de diseño |
| Agent view (`claude agents`) | — No se usó |
| Sesiones en paralelo y worktrees | — No se usó en el proyecto |
| Agent teams (experimental) | — No se usó |
| Workflows dinámicos y `/batch` | — No se usó |
| Projects, Code Mode y `claude -p` | — No se usó |

## Parte 10 · Terminal frente a Desktop

Tabla de referencia del curso. No cambia nada en el proyecto. La configuración de hooks, skills, MCP y `settings.json` queda compartida entre terminal y Desktop, porque vive en el repositorio.

## Parte 11 · Costos, seguridad y buenas prácticas

**Las 8 buenas prácticas**

1. ◐ `/init` y un `CLAUDE.md` corto: hay `CLAUDE.md`, pero es más extenso que el ejemplo del curso.
2. ✅ Modo Plan antes de cambios grandes (`docs/PLAN.md` antes del código).
3. ✅ Revisar los cambios antes del commit (diff antes de cada commit).
4. ✅ Lo repetido, en skills (`nuevo-modulo`, `verify`).
5. ✅ Lo que nunca debe fallar, en hooks (`proteger_db.py`, `ruff format`).
6. ✅ Lo de afuera, por MCP (`angular-cli`).
7. — Varias tareas en paralelo: no se usó en el proyecto.
8. ⏳ Vigilar `/context`: no se ha revisado.

**Costos**

- ⏳ `/usage`, `/context` y `/skill-doctor` no se han corrido para este proyecto.
- Modelos baratos para tareas repetidas: el subagente `tester` usa `sonnet`.

**Seguridad**

- ✅ Las skills de terceros están fijadas con su commit en `skills-lock.json`.
- ✅ `.env` y la base `*.db` están en `.gitignore`.
- ⏳ No hay reglas `deny` en `.claude/settings.json`. El hook `PreToolUse` sí bloquea borrar `mitienda.db`.
- — `/sandbox` no se usó.

## Cómo levantar el proyecto

Los comandos completos (PowerShell) están en `CLAUDE.md`. Resumen:

```powershell
# Backend, desde backend/
.venv\Scripts\python -m uvicorn app.main:app --reload   # http://localhost:8000

# Frontend, desde frontend/
npm start                                               # http://localhost:4200
```

Para el asistente hace falta el modelo corriendo en el otro equipo; sin él, el asistente responde «no disponible» y el resto de la app sigue funcionando.

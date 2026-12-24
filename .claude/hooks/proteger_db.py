"""Hook PreToolUse: impide que Claude Code elimine backend/mitienda.db."""

import json
import os
import re
import sys
from fnmatch import fnmatch
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[2] / "backend"


def normalizar(ruta: str) -> str:
    return os.path.normcase(os.path.normpath(ruta))


BASE = normalizar(str(BACKEND / "mitienda.db"))
# La base y todas las carpetas que la contienen: borrar cualquiera la elimina.
PROTEGIDAS = [
    BASE,
    *(normalizar(str(p)) for p in BACKEND.parents),
    normalizar(str(BACKEND)),
]

NOMBRE = r"mitienda\.db(?!\.\w)"  # permite copias como mitienda.db.bak
MOVER = r"mv|move|mi|move-item|ren|rename-item|rni"
BORRAR = r"rm|del|erase|rd|rmdir|ri|remove-item|unlink|shred|truncate|clear-content|clc"
# Solo en posición de comando, para no confundir textos como un mensaje de commit.
INICIO = (
    r"(?:^|[|&({]|\b(?:xargs|sudo|command|do|then|else)\s(?:\s*-\S+)*"
    r"|-exec(?:dir)?\s|\s(?:-c|/c|-command)\s+[\"']?)\s*(?:[^\s\"']*[\\/])?"
)
VERBO = re.compile(rf"{INICIO}({MOVER}|{BORRAR})(?:\.exe)?(?=\s|$)", re.IGNORECASE)
CAMBIO_CARPETA = re.compile(
    r"(?:^|[({\"'])\s*(?:cd|pushd|set-location|sl)\s+(\"[^\"]+\"|'[^']+'|[^\s\"']+)",
    re.IGNORECASE,
)
FILTRO = re.compile(r"-(?:i?name|filter|include)\s+[\"']?([^\s\"']+)", re.IGNORECASE)
CODIGO = re.compile(
    r"os\.(?:remove|unlink|rename|replace)\b|\.(?:unlink|rename|replace)\(|rmtree|shutil\.move"
    r"|\.delete\(|::(?:delete|move)\(|unlinksync|rmsync|-delete\b",
    re.IGNORECASE,
)
LIMPIEZA_GIT = re.compile(
    r"\bgit\b.*\s(?:clean\b.*\s-\w*x|stash\b.*\s(?:-a\b|--all\b))", re.IGNORECASE
)
SIMULACION_GIT = re.compile(r"\s(?:-\w*n\w*|--dry-run)\b")


def resolver(texto: str, carpeta: str) -> str:
    texto = re.sub(r"^/([a-zA-Z])/", r"\1:/", texto.strip("\"'"))  # /c/... de Git Bash
    return normalizar(os.path.join(carpeta, texto))


def borra_la_base(comando: str, carpeta: str) -> bool:
    nombra_base = re.search(NOMBRE, comando, re.IGNORECASE) is not None
    if nombra_base and CODIGO.search(comando):
        return True
    if re.search(rf">\s*[\"']?[^\s;|&>\"']*{NOMBRE}", comando, re.IGNORECASE):
        return True

    # shortcut: revisa el texto, no interpreta el shell; un script o alias lo elude.
    # Si hace falta una garantía, usar permisos del sistema o copias de seguridad.
    for parte in re.split(r";|&&|\|\||\n", comando):
        if LIMPIEZA_GIT.search(parte) and not SIMULACION_GIT.search(parte):
            return True
        if cambio := CAMBIO_CARPETA.search(parte):
            carpeta = resolver(cambio[1], carpeta)
        verbo = VERBO.search(parte)
        if not verbo and not re.search(r"\s-delete\b", parte):
            continue
        if re.search(NOMBRE, parte, re.IGNORECASE) or (nombra_base and "$" in parte):
            return True
        if filtros := FILTRO.findall(parte):
            if any(fnmatch("mitienda.db", filtro.lower()) for filtro in filtros):
                return True
            continue
        rutas = [
            p
            for p in re.findall(r"\"[^\"]+\"|'[^']+'|[^\s|&(){}<>,\"']+", parte)
            if p[0] != "-"
        ]
        if verbo and re.fullmatch(MOVER, verbo[1], re.IGNORECASE):
            rutas = rutas[:-1]  # el destino puede ser backend/ sin peligro
        if any(
            fnmatch(p, resolver(ruta, carpeta)) for ruta in rutas for p in PROTEGIDAS
        ):
            return True
    return False


def main() -> None:
    sys.stdin.reconfigure(encoding="utf-8")
    datos = json.load(sys.stdin)
    entrada = datos["tool_input"]
    carpeta = datos.get("cwd") or os.getcwd()
    if datos["tool_name"] == "Write":
        bloquear = resolver(entrada["file_path"], carpeta) == BASE
    else:
        bloquear = borra_la_base(entrada["command"], carpeta)
    if bloquear:
        motivo = (
            "Bloqueado: este comando puede eliminar o reemplazar backend/mitienda.db. "
            "No busques otra forma de hacerlo; si es necesario, pide al usuario que lo haga."
        )
        salida = {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": motivo,
        }
        print(json.dumps({"hookSpecificOutput": salida}))


if __name__ == "__main__":
    main()

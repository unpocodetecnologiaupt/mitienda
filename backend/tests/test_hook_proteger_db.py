import json
import subprocess
import sys
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[2]
HOOK = RAIZ / ".claude" / "hooks" / "proteger_db.py"


def bloquea(herramienta: str, entrada: dict[str, str], carpeta: Path = RAIZ) -> bool:
    datos = {"tool_name": herramienta, "tool_input": entrada, "cwd": str(carpeta)}
    resultado = subprocess.run(
        [sys.executable, str(HOOK)],
        input=json.dumps(datos),
        capture_output=True,
        text=True,
        check=True,
    )
    if not resultado.stdout:
        return False
    return (
        json.loads(resultado.stdout)["hookSpecificOutput"]["permissionDecision"]
        == "deny"
    )


@pytest.mark.parametrize(
    "comando",
    [
        "rm backend/mitienda.db",
        "rm -f backend/mitienda.db-wal",
        "cd backend && rm -f *.db",
        "cd backend; Remove-Item *",
        "Remove-Item -Recurse -Force backend",
        "rm -rf .",
        f'Remove-Item "{RAIZ}" -Recurse',
        "Get-ChildItem backend -Filter *.db | Remove-Item",
        "Get-ChildItem backend\\*.db | ForEach-Object { Remove-Item $_ }",
        "$f = 'backend/mitienda.db'; Remove-Item $f",
        "find . -name '*.db' -delete",
        "find . -name '*.db' -exec rm {} +",
        "cmd /c del backend\\MITIENDA.DB",
        'bash -c "rm backend/mitienda.db"',
        "mv backend/mitienda.db otra.db",
        "Rename-Item backend/mitienda.db otra.db",
        "python -c \"import os; os.remove('backend/mitienda.db')\"",
        "echo > backend/mitienda.db",
        "git clean -fdx",
        "git stash --all",
    ],
)
def test_bloquea_borrado(comando: str) -> None:
    assert bloquea("Bash", {"command": comando})


@pytest.mark.parametrize(
    "comando",
    [
        "ls backend/mitienda.db",
        "cp backend/mitienda.db backend/mitienda.db.bak",
        "rm backend/mitienda.db.bak",
        "rm -rf backend/.pytest_cache 2>/dev/null",
        "rm backend/app/*.pyc",
        "mv nota.py backend/",
        "cmd /c del nota.txt",
        "find . -name __pycache__ -exec rm -rf {} +",
        "Get-ChildItem backend -Recurse -Filter __pycache__ | Remove-Item -Recurse",
        'git commit -m "Impide rm mitienda.db"',
        "git clean -ndx",
        "git clean -fd",
        "cd backend && .venv/Scripts/python -m pytest",
    ],
)
def test_permite_uso_normal(comando: str) -> None:
    assert not bloquea("Bash", {"command": comando})


def test_borrar_todo_en_otra_carpeta_se_permite(tmp_path: Path) -> None:
    assert not bloquea("Bash", {"command": "rm -rf *"}, tmp_path)


def test_write_solo_bloquea_la_base() -> None:
    assert bloquea("Write", {"file_path": str(RAIZ / "backend" / "mitienda.db")})
    assert not bloquea("Write", {"file_path": str(RAIZ / "backend" / "app" / "db.py")})

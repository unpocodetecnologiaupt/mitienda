"""Errores de validación (422) en español."""

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

MENSAJES: dict[str, str] = {
    "missing": "Campo obligatorio",
    "extra_forbidden": "Campo no permitido",
    "string_too_short": "Debe tener al menos {min_length} caracteres",
    "string_too_long": "Debe tener como máximo {max_length} caracteres",
    "greater_than_equal": "Debe ser mayor o igual que {ge}",
    "less_than_equal": "Debe ser menor o igual que {le}",
    "int_parsing": "Debe ser un número entero",
    "int_type": "Debe ser un número entero",
    "int_from_float": "Debe ser un número entero",
    "too_short": "Debe tener al menos {min_length} elementos",
    "too_long": "Debe tener como máximo {max_length} elementos",
    "string_pattern_mismatch": "Usa solo números, espacios, paréntesis, guiones o un + al inicio",
    "value_error": "{error}",
    "json_invalid": "El JSON no es válido",
}


async def responder_validacion(
    _: Request, error: RequestValidationError
) -> JSONResponse:
    detalle: list[dict[str, object]] = [
        {
            "type": e["type"],
            "loc": e["loc"],
            "msg": MENSAJES.get(e["type"], "Valor no válido").format(
                **e.get("ctx", {})
            ),
        }
        for e in error.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": detalle})

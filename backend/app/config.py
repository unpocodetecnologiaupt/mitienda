from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

RAIZ_BACKEND: Path = Path(__file__).resolve().parent.parent


class Config(BaseSettings):
    # "ignore": .env ya trae variables de fases posteriores.
    model_config = SettingsConfigDict(env_file=RAIZ_BACKEND / ".env", extra="ignore")

    ruta_db: Path = RAIZ_BACKEND / "mitienda.db"
    envios_mcp_url: str = ""
    envios_remitente_nombre: str = ""
    envios_remitente_ciudad: str = ""
    envios_remitente_direccion: str = ""
    envios_sync_segundos: int = Field(60, ge=1)
    llm_base_url: str = ""
    llm_api_key: str = ""
    llm_timeout_segundos: int = Field(60, ge=1)


def obtener_config() -> Config:
    return Config()

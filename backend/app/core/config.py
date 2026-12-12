from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Backend settings loaded strictly from backend/.env and OS environment."""

    app_name: str = "EARTHWORM 2.0 Irrigation Backend"
    app_version: str = "2.0.0"

    # Supabase PostgreSQL connection string (kept strictly server-side)
    database_url: str = ""

    # Optional startup demonstration seeding (disabled by default)
    seed_demo_data: bool = False

    # Copernicus Data Space Ecosystem (CDSE) OAuth2 credentials
    copernicus_client_id: str = ""
    copernicus_client_secret: str = ""
    copernicus_token_url: str = (
        "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
    )
    copernicus_statistical_url: str = (
        "https://sh.dataspace.copernicus.eu/api/v1/statistics"
    )

    # Open-Meteo live weather endpoint (free, no key required)
    open_meteo_base_url: str = "https://api.open-meteo.com/v1/forecast"

    # Optional SMS gateway configuration (server-side only; disabled when blank)
    sms_provider_url: str = ""
    sms_api_key: str = ""
    sms_sender_id: str = "EARTHWORM"

    # CORS origins for React + Vite frontend
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173"
    )

    api_host: str = "0.0.0.0"
    api_port: int = 8000

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def has_supabase_database(self) -> bool:
        url = self.database_url.strip().lower()
        return url.startswith("postgres://") or url.startswith("postgresql")

    @property
    def has_copernicus_credentials(self) -> bool:
        return bool(
            self.copernicus_client_id.strip()
            and self.copernicus_client_secret.strip()
        )

    @property
    def has_sms_provider(self) -> bool:
        return bool(self.sms_provider_url.strip() and self.sms_api_key.strip())

    def normalized_database_url(self) -> str:
        """Normalize Supabase postgres:// URIs to SQLAlchemy psycopg3 format with SSL."""
        raw = self.database_url.strip()
        if not raw:
            return ""
        if raw.startswith("postgres://"):
            raw = "postgresql+psycopg://" + raw[len("postgres://") :]
        elif raw.startswith("postgresql://") and "+psycopg" not in raw:
            raw = "postgresql+psycopg://" + raw[len("postgresql://") :]
        if "supabase" in raw.lower() and "sslmode=" not in raw.lower():
            sep = "&" if "?" in raw else "?"
            raw = f"{raw}{sep}sslmode=require"
        return raw


@lru_cache
def get_settings() -> Settings:
    return Settings()

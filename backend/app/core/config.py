"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Central configuration for the CaseChronicle FastAPI backend."""

    app_name: str = "CaseChronicle API"
    app_version: str = "0.1.0"
    environment: str = "development"
    debug: bool = True
    auto_create_db: bool = True
    storage_backend: str = "local"
    r2_endpoint_url: str = ""
    r2_bucket_name: str = ""
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""
    api_v1_prefix: str = "/api/v1"

    host: str = "127.0.0.1"
    port: int = 8000

    database_url: str = f"sqlite:///{(BACKEND_ROOT / 'casechronicle.db').as_posix()}"

    cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["http://127.0.0.1:5173", "http://localhost:5173"]
    )

    upload_dir: Path = BACKEND_ROOT / "uploads"
    max_upload_size_mb: int = 10
    max_files_per_case: int = 20
    allowed_evidence_extensions: tuple[str, ...] = (".csv", ".tsv", ".json", ".jsonl")

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: str | list[str]) -> list[str]:
        """Parse comma-separated CORS origins or return an existing list."""
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @field_validator("upload_dir", mode="before")
    @classmethod
    def resolve_upload_dir(cls, value: str | Path) -> Path:
        """Resolve relative upload directories against the backend root."""
        path = Path(value)
        if not path.is_absolute():
            return (BACKEND_ROOT / path).resolve()
        return path


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()

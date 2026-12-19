"""Tests for application configuration loading and parsing."""

from pathlib import Path

from app.core.config import Settings


def test_settings_defaults_and_cors_parsing(tmp_path: Path) -> None:
    """Verify comma-separated CORS origins and default configuration values."""
    settings = Settings(
        cors_origins="http://127.0.0.1:5173, http://localhost:5173",
        upload_dir=tmp_path / "uploads",
    )

    assert settings.app_name == "CaseChronicle API"
    assert settings.api_v1_prefix == "/api/v1"
    assert settings.cors_origins == ["http://127.0.0.1:5173", "http://localhost:5173"]
    assert settings.upload_dir.is_absolute()

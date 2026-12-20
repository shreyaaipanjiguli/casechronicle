"""Tests for application startup database isolation."""

from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import inspect

from app.core.config import Settings
from app.core.database import build_engine
from app.main import create_application


def test_startup_initializes_custom_settings_database(tmp_path: Path) -> None:
    database_path = tmp_path / "isolated_startup.db"
    settings = Settings(
        database_url=f"sqlite:///{database_path.as_posix()}",
        upload_dir=tmp_path / "uploads",
        environment="test",
        debug=True,
        auto_create_db=True,
    )

    app = create_application(custom_settings=settings)
    with TestClient(app):
        assert database_path.exists()

    engine = build_engine(settings.database_url)
    try:
        tables = set(inspect(engine).get_table_names())
    finally:
        engine.dispose()

    assert "investigation_cases" in tables
    assert "evidence_files" in tables
    assert "events" in tables


def test_startup_can_skip_automatic_database_creation(tmp_path: Path) -> None:
    database_path = tmp_path / "migration_managed.db"
    settings = Settings(
        database_url=f"sqlite:///{database_path.as_posix()}",
        upload_dir=tmp_path / "uploads",
        environment="production",
        debug=False,
        auto_create_db=False,
    )

    app = create_application(custom_settings=settings)
    with TestClient(app):
        pass

    assert not database_path.exists()

"""Tests for SQLAlchemy database initialization and entity schema creation."""

from sqlalchemy import inspect
from sqlalchemy.orm import Session

from app.core.database import check_database_connection
from app.models import InvestigationCase


EXPECTED_TABLES = {
    "investigation_cases",
    "evidence_files",
    "field_mappings",
    "events",
    "entities",
    "findings",
    "audit_logs",
}


def test_database_initializes_all_core_tables(db_session: Session) -> None:
    """Verify all 7 forensic domain tables are created by SQLAlchemy metadata."""
    inspector = inspect(db_session.get_bind())
    tables = set(inspector.get_table_names())

    assert EXPECTED_TABLES.issubset(tables)


def test_database_connection_probe_and_uuid_roundtrip(db_session: Session) -> None:
    """Verify connectivity check and UUID primary key persistence."""
    connected, error = check_database_connection(db_session)
    assert connected is True
    assert error is None

    case = InvestigationCase(
        case_number="CC-TEST-001",
        title="Foundation Schema Verification",
        default_timezone="UTC",
    )
    db_session.add(case)
    db_session.commit()
    db_session.refresh(case)

    assert case.id is not None
    assert case.status == "open"
    assert case.created_at is not None

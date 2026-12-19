"""Append-only audit logging service for forensic traceability."""

import uuid
from typing import Any

from sqlalchemy.orm import Session

from app.models.audit import AuditLog


def record_audit_log(
    db: Session,
    *,
    action: str,
    case_id: uuid.UUID | None = None,
    actor: str = "investigator",
    entity_type: str | None = None,
    entity_id: str | None = None,
    details: dict[str, Any] | None = None,
) -> AuditLog:
    """Add an AuditLog entry to the active SQLAlchemy session."""
    entry = AuditLog(
        case_id=case_id,
        action=action,
        actor=actor,
        entity_type=entity_type,
        entity_id=entity_id,
        details_json=details,
    )
    db.add(entry)
    return entry

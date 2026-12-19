"""Service layer for Case Management CRUD and safe archival."""

import uuid
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.audit import AuditLog
from app.models.base import utc_now
from app.models.case import InvestigationCase
from app.models.entity import Entity
from app.models.event import Event
from app.models.evidence import EvidenceFile
from app.models.finding import Finding
from app.schemas.case import CaseArchiveResponse, CaseCreate, CaseResponse, CaseUpdate
from app.services.audit_service import record_audit_log


def _generate_case_number(db: Session) -> str:
    """Generate a unique human-readable case reference when none is supplied."""
    date_part = datetime.now(timezone.utc).strftime("%Y%m%d")
    for _ in range(10):
        candidate = f"CC-{date_part}-{uuid.uuid4().hex[:6].upper()}"
        exists = db.scalar(
            select(InvestigationCase.id).where(InvestigationCase.case_number == candidate)
        )
        if exists is None:
            return candidate
    return f"CC-{uuid.uuid4().hex[:10].upper()}"


def _to_case_response(
    case: InvestigationCase,
    *,
    evidence_count: int = 0,
    valid_events_count: int = 0,
    invalid_records_count: int = 0,
    findings_count: int = 0,
    entities_count: int = 0,
) -> CaseResponse:
    return CaseResponse(
        id=case.id,
        case_number=case.case_number,
        title=case.title,
        description=case.description,
        status=case.status,
        default_timezone=case.default_timezone,
        evidence_count=evidence_count,
        valid_events_count=valid_events_count,
        invalid_records_count=invalid_records_count,
        findings_count=findings_count,
        entities_count=entities_count,
        created_at=case.created_at,
        updated_at=case.updated_at,
        archived_at=case.archived_at,
    )


def get_case_or_404(db: Session, case_id: uuid.UUID) -> InvestigationCase:
    """Fetch an InvestigationCase by UUID or raise HTTP 404."""
    case = db.get(InvestigationCase, case_id)
    if case is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Investigation case '{case_id}' was not found.",
        )
    return case


def _get_case_metrics(db: Session, case_ids: list[uuid.UUID]) -> dict[uuid.UUID, dict[str, int]]:
    if not case_ids:
        return {}
    metrics: dict[uuid.UUID, dict[str, int]] = {
        cid: {
            "evidence_count": 0,
            "valid_events_count": 0,
            "invalid_records_count": 0,
            "findings_count": 0,
            "entities_count": 0,
        }
        for cid in case_ids
    }
    for cid, cnt in db.execute(
        select(EvidenceFile.case_id, func.count(EvidenceFile.id))
        .where(EvidenceFile.case_id.in_(case_ids))
        .group_by(EvidenceFile.case_id)
    ).all():
        metrics[cid]["evidence_count"] = int(cnt)

    for cid, cnt in db.execute(
        select(Event.case_id, func.count(Event.id))
        .where(
            Event.case_id.in_(case_ids),
            Event.timestamp_status == "valid",
            Event.parse_status == "valid",
        )
        .group_by(Event.case_id)
    ).all():
        metrics[cid]["valid_events_count"] = int(cnt)

    for cid, cnt in db.execute(
        select(Event.case_id, func.count(Event.id))
        .where(
            Event.case_id.in_(case_ids),
            (Event.timestamp_status != "valid") | (Event.parse_status != "valid"),
        )
        .group_by(Event.case_id)
    ).all():
        metrics[cid]["invalid_records_count"] = int(cnt)

    for cid, cnt in db.execute(
        select(Finding.case_id, func.count(Finding.id))
        .where(Finding.case_id.in_(case_ids))
        .group_by(Finding.case_id)
    ).all():
        metrics[cid]["findings_count"] = int(cnt)

    for cid, cnt in db.execute(
        select(Entity.case_id, func.count(Entity.id))
        .where(Entity.case_id.in_(case_ids))
        .group_by(Entity.case_id)
    ).all():
        metrics[cid]["entities_count"] = int(cnt)

    return metrics


def create_case(db: Session, payload: CaseCreate) -> CaseResponse:
    """Create a new investigation case and write an audit log entry."""
    case_number = payload.case_number or _generate_case_number(db)

    existing = db.scalar(
        select(InvestigationCase.id).where(InvestigationCase.case_number == case_number)
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A case with reference '{case_number}' already exists.",
        )

    case = InvestigationCase(
        case_number=case_number,
        title=payload.title,
        description=payload.description,
        status="open",
        default_timezone=payload.default_timezone,
    )
    db.add(case)
    db.flush()

    record_audit_log(
        db,
        action="case_created",
        case_id=case.id,
        entity_type="investigation_case",
        entity_id=str(case.id),
        details={
            "case_number": case.case_number,
            "title": case.title,
            "default_timezone": case.default_timezone,
        },
    )
    db.commit()
    db.refresh(case)
    return _to_case_response(case, evidence_count=0)


def list_cases(
    db: Session,
    *,
    include_archived: bool = False,
    status_filter: str | None = None,
) -> list[CaseResponse]:
    """List investigation cases ordered by newest update, with live evidence counts."""
    stmt = select(InvestigationCase).order_by(InvestigationCase.created_at.desc())
    if status_filter:
        stmt = stmt.where(InvestigationCase.status == status_filter)
    elif not include_archived:
        stmt = stmt.where(InvestigationCase.status != "archived")

    cases = list(db.scalars(stmt).all())
    metrics = _get_case_metrics(db, [c.id for c in cases])
    return [_to_case_response(c, **metrics[c.id]) for c in cases]


def get_case_detail(db: Session, case_id: uuid.UUID) -> CaseResponse:
    """Return a single investigation case with its live database counts."""
    case = get_case_or_404(db, case_id)
    metrics = _get_case_metrics(db, [case.id])
    return _to_case_response(case, **metrics[case.id])


def update_case(db: Session, case_id: uuid.UUID, payload: CaseUpdate) -> CaseResponse:
    """Update mutable metadata on an investigation case and audit the changes."""
    case = get_case_or_404(db, case_id)
    changes: dict[str, dict[str, str | None]] = {}

    if payload.case_number is not None and payload.case_number != case.case_number:
        conflict = db.scalar(
            select(InvestigationCase.id).where(
                InvestigationCase.case_number == payload.case_number,
                InvestigationCase.id != case.id,
            )
        )
        if conflict is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"A case with reference '{payload.case_number}' already exists.",
            )
        changes["case_number"] = {"from": case.case_number, "to": payload.case_number}
        case.case_number = payload.case_number

    if payload.title is not None and payload.title != case.title:
        changes["title"] = {"from": case.title, "to": payload.title}
        case.title = payload.title

    if payload.description is not None and payload.description != case.description:
        changes["description"] = {"from": case.description, "to": payload.description}
        case.description = payload.description

    if payload.default_timezone is not None and payload.default_timezone != case.default_timezone:
        changes["default_timezone"] = {
            "from": case.default_timezone,
            "to": payload.default_timezone,
        }
        case.default_timezone = payload.default_timezone

    if payload.status is not None and payload.status != case.status:
        changes["status"] = {"from": case.status, "to": payload.status}
        case.status = payload.status
        if payload.status == "archived" and case.archived_at is None:
            case.archived_at = utc_now()
        elif payload.status != "archived":
            case.archived_at = None

    if changes:
        record_audit_log(
            db,
            action="case_updated",
            case_id=case.id,
            entity_type="investigation_case",
            entity_id=str(case.id),
            details={"changes": changes},
        )
        db.commit()
        db.refresh(case)

    metrics = _get_case_metrics(db, [case.id])
    return _to_case_response(case, **metrics[case.id])


def archive_case(db: Session, case_id: uuid.UUID) -> CaseArchiveResponse:
    """Safely archive a case without deleting preserved evidence or audit logs."""
    case = get_case_or_404(db, case_id)
    already_archived = case.status == "archived"

    if not already_archived:
        previous_status = case.status
        case.status = "archived"
        case.archived_at = utc_now()
        record_audit_log(
            db,
            action="case_archived",
            case_id=case.id,
            entity_type="investigation_case",
            entity_id=str(case.id),
            details={"previous_status": previous_status, "policy": "non_destructive_archive"},
        )
        db.commit()
        db.refresh(case)

    metrics = _get_case_metrics(db, [case.id])
    case_resp = _to_case_response(case, **metrics[case.id])
    return CaseArchiveResponse(
        case=case_resp,
        message=(
            "Case was already archived."
            if already_archived
            else f"Case '{case.case_number}' archived safely."
        ),
        policy="non_destructive_archive: preserved evidence files, normalized events, and audit logs remain intact.",
    )


def list_case_audit_logs(db: Session, case_id: uuid.UUID) -> list[AuditLog]:
    """Return audit history for a specific case ordered newest first."""
    get_case_or_404(db, case_id)
    stmt = (
        select(AuditLog)
        .where(AuditLog.case_id == case_id)
        .order_by(AuditLog.created_at.desc())
    )
    return list(db.scalars(stmt).all())

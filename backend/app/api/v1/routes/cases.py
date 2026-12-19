"""Case management API routes."""

import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.case import (
    AuditLogResponse,
    CaseArchiveResponse,
    CaseCreate,
    CaseResponse,
    CaseUpdate,
)
from app.services import case_service

router = APIRouter(prefix="/cases", tags=["Cases"])


@router.post(
    "",
    response_model=CaseResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create an investigation case",
)
def create_case_endpoint(
    payload: CaseCreate,
    db: Session = Depends(get_db),
) -> CaseResponse:
    """Create a new investigation case workspace."""
    return case_service.create_case(db, payload)


@router.get(
    "",
    response_model=list[CaseResponse],
    summary="List investigation cases",
)
def list_cases_endpoint(
    include_archived: bool = Query(default=False, description="Include archived cases"),
    status_filter: str | None = Query(default=None, alias="status", description="Filter by case status"),
    db: Session = Depends(get_db),
) -> list[CaseResponse]:
    """List cases with live evidence counts."""
    return case_service.list_cases(
        db,
        include_archived=include_archived,
        status_filter=status_filter,
    )


@router.get(
    "/{case_id}",
    response_model=CaseResponse,
    summary="Get investigation case details",
)
def get_case_endpoint(
    case_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> CaseResponse:
    """Fetch a single case by ID."""
    return case_service.get_case_detail(db, case_id)


@router.patch(
    "/{case_id}",
    response_model=CaseResponse,
    summary="Update investigation case details",
)
def update_case_endpoint(
    case_id: uuid.UUID,
    payload: CaseUpdate,
    db: Session = Depends(get_db),
) -> CaseResponse:
    """Update title, description, reference, status, or default timezone."""
    return case_service.update_case(db, case_id, payload)


@router.delete(
    "/{case_id}",
    response_model=CaseArchiveResponse,
    summary="Archive an investigation case (non-destructive)",
)
def archive_case_endpoint(
    case_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> CaseArchiveResponse:
    """Archive a case while preserving all evidence files and audit history."""
    return case_service.archive_case(db, case_id)


@router.get(
    "/{case_id}/audit-logs",
    response_model=list[AuditLogResponse],
    summary="List audit logs for a case",
)
def list_case_audit_logs_endpoint(
    case_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> list[AuditLogResponse]:
    """Return operational audit log entries for a case."""
    logs = case_service.list_case_audit_logs(db, case_id)
    return [AuditLogResponse.model_validate(item) for item in logs]

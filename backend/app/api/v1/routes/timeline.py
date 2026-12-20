"""Timeline, Event Detail, Raw Source Inspection, and Invalid Records API routes."""

import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.timeline import (
    EventDetailResponse,
    InvalidRecordsResponse,
    RawEventInspectionResponse,
    TimelineResponse,
)
from app.services import timeline_service

router = APIRouter(tags=["Timeline & Source Inspection"])


@router.get(
    "/cases/{case_id}/timeline",
    response_model=TimelineResponse,
    summary="Query unified chronological timeline for a case",
)
def get_case_timeline_endpoint(
    case_id: uuid.UUID,
    order: Literal["asc", "desc"] = Query(default="asc", description="Chronological sort order"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    search: str | None = Query(default=None, description="Search across identifiers, event type, and summary"),
    evidence_file_id: uuid.UUID | None = Query(default=None, description="Filter by source evidence file"),
    event_type: str | None = Query(default=None, description="Filter by normalized event type"),
    activity_category: str | None = Query(
        default=None,
        description="Friendly activity category (all, login, network, file, download, transaction, other)",
    ),
    user: str | None = Query(default=None, description="Filter by user/actor identifier"),
    ip: str | None = Query(default=None, description="Filter by source IP"),
    device: str | None = Query(default=None, description="Filter by device identifier"),
    transaction: str | None = Query(default=None, description="Filter by transaction ID"),
    start_utc: datetime | None = Query(default=None, description="Inclusive UTC start bound"),
    end_utc: datetime | None = Query(default=None, description="Inclusive UTC end bound"),
    timestamp_status: str | None = Query(
        default="valid",
        description="Timestamp status filter ('valid' by default, or 'all')",
    ),
    duplicate_only: bool = Query(default=False, description="Only show events flagged in a duplicate group"),
    cross_source_only: bool = Query(default=False, description="Only show events sharing an identifier across 2+ files"),
    flagged_by_rule_only: bool = Query(default=False, description="Only show events referenced by R1-R8 pattern rules"),
    bookmarked_only: bool = Query(default=False, description="Only show key events bookmarked by the investigator"),
    db: Session = Depends(get_db),
) -> TimelineResponse:
    """Return paginated, filtered chronological events for a case."""
    return timeline_service.get_case_timeline(
        db,
        case_id=case_id,
        order=order,
        page=page,
        page_size=page_size,
        search=search,
        evidence_file_id=evidence_file_id,
        event_type=event_type,
        activity_category=activity_category,
        user=user,
        ip=ip,
        device=device,
        transaction=transaction,
        start_utc=start_utc,
        end_utc=end_utc,
        timestamp_status=timestamp_status,
        duplicate_only=duplicate_only,
        cross_source_only=cross_source_only,
        flagged_by_rule_only=flagged_by_rule_only,
        bookmarked_only=bookmarked_only,
    )


@router.get(
    "/cases/{case_id}/invalid-records",
    response_model=InvalidRecordsResponse,
    summary="List quarantined and structurally invalid records for a case",
)
def get_case_invalid_records_endpoint(
    case_id: uuid.UUID,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    parse_status: str | None = Query(default=None, description="Filter by parse_status"),
    evidence_file_id: uuid.UUID | None = Query(default=None, description="Filter by evidence file"),
    db: Session = Depends(get_db),
) -> InvalidRecordsResponse:
    """List invalid, missing, ambiguous DST, nonexistent DST, and structural anomaly records."""
    return timeline_service.get_case_invalid_records(
        db,
        case_id=case_id,
        page=page,
        page_size=page_size,
        parse_status=parse_status,
        evidence_file_id=evidence_file_id,
    )


@router.get(
    "/events/{event_id}",
    response_model=EventDetailResponse,
    summary="Get full details and traceability metadata for a single event",
)
def get_event_detail_endpoint(
    event_id: uuid.UUID,
    case_id: uuid.UUID | None = Query(default=None, description="Optional case ownership guard"),
    db: Session = Depends(get_db),
) -> EventDetailResponse:
    """Return normalized event metadata, extracted identifiers, and original source reference."""
    return timeline_service.get_event_detail(db, event_id=event_id, case_id=case_id)


@router.get(
    "/events/{event_id}/raw",
    response_model=RawEventInspectionResponse,
    summary="Inspect untouched original source record for an event",
)
def get_event_raw_endpoint(
    event_id: uuid.UUID,
    case_id: uuid.UUID | None = Query(default=None, description="Optional case ownership guard"),
    db: Session = Depends(get_db),
) -> RawEventInspectionResponse:
    """Read original record directly from preserved evidence (SHA-256 verified)."""
    return timeline_service.get_event_raw_source(db, event_id=event_id, case_id=case_id)

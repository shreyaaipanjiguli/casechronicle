"""API routes for Bookmarks (Key Events), Filtered Timeline Export, and Evidence Integrity Verification."""

import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.investigator_tools import (
    BookmarkItemResponse,
    BookmarkUpsertRequest,
    EvidenceVerifyResponse,
)
from app.services import export_service, tools_service

router = APIRouter(tags=["Investigator Tools"])


@router.get(
    "/cases/{case_id}/bookmarks",
    response_model=list[BookmarkItemResponse],
    summary="List key events bookmarked by the investigator",
)
def list_bookmarks_endpoint(
    case_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> list[BookmarkItemResponse]:
    """Return bookmarked key events ordered chronologically."""
    return tools_service.list_case_bookmarks(db, case_id)


@router.post(
    "/cases/{case_id}/bookmarks",
    response_model=BookmarkItemResponse,
    summary="Bookmark an event or update its investigator note",
)
def upsert_bookmark_endpoint(
    case_id: uuid.UUID,
    payload: BookmarkUpsertRequest,
    db: Session = Depends(get_db),
) -> BookmarkItemResponse:
    """Create or update a bookmark on an event belonging to the case."""
    return tools_service.upsert_bookmark(db, case_id=case_id, payload=payload)


@router.delete(
    "/cases/{case_id}/bookmarks/{event_id}",
    summary="Remove a key event bookmark",
)
def delete_bookmark_endpoint(
    case_id: uuid.UUID,
    event_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Remove bookmark from an event."""
    return tools_service.delete_bookmark(db, case_id=case_id, event_id=event_id)


@router.post(
    "/cases/{case_id}/evidence/verify",
    response_model=EvidenceVerifyResponse,
    summary="Verify SHA-256 integrity of every stored evidence file in a case",
)
def verify_case_evidence_endpoint(
    case_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> EvidenceVerifyResponse:
    """Recompute SHA-256 on disk for all uploaded files in a case and report mismatches."""
    return tools_service.verify_case_evidence_files(db, case_id)


@router.get(
    "/cases/{case_id}/timeline/export",
    summary="Export currently filtered timeline events as CSV or JSON",
)
def export_timeline_endpoint(
    case_id: uuid.UUID,
    format: Literal["csv", "json"] = Query(default="csv"),
    order: Literal["asc", "desc"] = Query(default="asc"),
    search: str | None = Query(default=None),
    evidence_file_id: uuid.UUID | None = Query(default=None),
    event_type: str | None = Query(default=None),
    activity_category: str | None = Query(default=None),
    user: str | None = Query(default=None),
    ip: str | None = Query(default=None),
    device: str | None = Query(default=None),
    transaction: str | None = Query(default=None),
    start_utc: datetime | None = Query(default=None),
    end_utc: datetime | None = Query(default=None),
    timestamp_status: str | None = Query(default="valid"),
    duplicate_only: bool = Query(default=False),
    cross_source_only: bool = Query(default=False),
    flagged_by_rule_only: bool = Query(default=False),
    bookmarked_only: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> Response:
    """Download CSV or JSON export of matching timeline events."""
    raw_bytes, media_type, filename = export_service.export_filtered_timeline(
        db,
        case_id=case_id,
        export_format=format,
        order=order,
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
    return Response(
        content=raw_bytes,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )

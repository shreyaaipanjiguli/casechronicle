"""Investigator tools service: Key Event Bookmarks and Bulk Evidence SHA-256 Verification."""

import uuid
from pathlib import Path

from fastapi import HTTPException, status
from sqlalchemy import asc, delete, select
from sqlalchemy.orm import Session

from app.models.base import utc_now
from app.models.bookmark import EventBookmark
from app.models.event import Event
from app.models.evidence import EvidenceFile
from app.schemas.investigator_tools import (
    BookmarkItemResponse,
    BookmarkUpsertRequest,
    EvidenceVerifyFileItem,
    EvidenceVerifyResponse,
)
from app.services.audit_service import record_audit_log
from app.services.case_service import get_case_or_404
from app.core.config import get_settings
from app.services.evidence_storage import read_evidence_bytes
from app.utils.hashing import compute_sha256_bytes


def list_case_bookmarks(db: Session, case_id: uuid.UUID) -> list[BookmarkItemResponse]:
    """Return all bookmarked key events in chronological order."""
    get_case_or_404(db, case_id)
    rows = db.execute(
        select(EventBookmark, Event, EvidenceFile.original_filename)
        .join(Event, EventBookmark.event_id == Event.id)
        .join(EvidenceFile, Event.evidence_file_id == EvidenceFile.id)
        .where(EventBookmark.case_id == case_id)
        .order_by(asc(Event.normalized_timestamp_utc), asc(EventBookmark.created_at))
    ).all()

    return [
        BookmarkItemResponse(
            id=bm.id,
            case_id=bm.case_id,
            event_id=bm.event_id,
            note=bm.note,
            created_at=bm.created_at,
            source_filename=fname,
            record_index=ev.record_index,
            raw_timestamp=ev.raw_timestamp,
            normalized_timestamp_utc=ev.normalized_timestamp_utc,
            event_type=ev.event_type,
            actor_identifier=ev.actor_identifier,
            source_ip=ev.source_ip,
            device_identifier=ev.device_identifier,
            transaction_id=ev.transaction_id,
            summary=ev.summary,
        )
        for bm, ev, fname in rows
    ]


def upsert_bookmark(
    db: Session,
    *,
    case_id: uuid.UUID,
    payload: BookmarkUpsertRequest,
) -> BookmarkItemResponse:
    """Bookmark an event for Key Events review or update its note."""
    get_case_or_404(db, case_id)
    ev = db.get(Event, payload.event_id)
    if ev is None or ev.case_id != case_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Event '{payload.event_id}' not found in case '{case_id}'.",
        )

    existing = db.scalar(
        select(EventBookmark).where(
            EventBookmark.case_id == case_id,
            EventBookmark.event_id == payload.event_id,
        )
    )
    cleaned_note = payload.note.strip() if payload.note else None
    if existing is not None:
        existing.note = cleaned_note
        bm = existing
    else:
        bm = EventBookmark(case_id=case_id, event_id=ev.id, note=cleaned_note)
        db.add(bm)

    record_audit_log(
        db,
        action="event_bookmarked",
        case_id=case_id,
        entity_type="event",
        entity_id=str(ev.id),
        details={"note": cleaned_note},
    )
    db.commit()
    db.refresh(bm)

    ef = db.get(EvidenceFile, ev.evidence_file_id)
    fname = ef.original_filename if ef else str(ev.evidence_file_id)
    return BookmarkItemResponse(
        id=bm.id,
        case_id=bm.case_id,
        event_id=bm.event_id,
        note=bm.note,
        created_at=bm.created_at,
        source_filename=fname,
        record_index=ev.record_index,
        raw_timestamp=ev.raw_timestamp,
        normalized_timestamp_utc=ev.normalized_timestamp_utc,
        event_type=ev.event_type,
        actor_identifier=ev.actor_identifier,
        source_ip=ev.source_ip,
        device_identifier=ev.device_identifier,
        transaction_id=ev.transaction_id,
        summary=ev.summary,
    )


def delete_bookmark(
    db: Session,
    *,
    case_id: uuid.UUID,
    event_id: uuid.UUID,
) -> dict[str, str]:
    """Remove an investigator bookmark from a timeline event."""
    get_case_or_404(db, case_id)
    deleted = db.execute(
        delete(EventBookmark).where(
            EventBookmark.case_id == case_id,
            EventBookmark.event_id == event_id,
        )
    )
    if deleted.rowcount == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Bookmark not found.",
        )
    db.commit()
    return {"status": "removed", "event_id": str(event_id)}


def verify_case_evidence_files(db: Session, case_id: uuid.UUID) -> EvidenceVerifyResponse:
    """Recompute SHA-256 hashes on disk for every uploaded file in a case."""
    get_case_or_404(db, case_id)
    evidence_files = list(
        db.scalars(
            select(EvidenceFile)
            .where(EvidenceFile.case_id == case_id)
            .order_by(EvidenceFile.uploaded_at.asc())
        ).all()
    )

    results: list[EvidenceVerifyFileItem] = []
    ok_count = 0
    mismatch_count = 0
    missing_count = 0

    for ef in evidence_files:
        try:
            preserved_bytes = read_evidence_bytes(ef.stored_path, get_settings())
        except FileNotFoundError:
            missing_count += 1
            results.append(
                EvidenceVerifyFileItem(
                    evidence_id=ef.id,
                    original_filename=ef.original_filename,
                    expected_sha256=ef.sha256_hash,
                    actual_sha256=None,
                    status="MISSING",
                    detail="Stored evidence object could not be found.",
                )
            )
            continue

        actual_hash = compute_sha256_bytes(preserved_bytes)
        if actual_hash == ef.sha256_hash:
            ok_count += 1
            results.append(
                EvidenceVerifyFileItem(
                    evidence_id=ef.id,
                    original_filename=ef.original_filename,
                    expected_sha256=ef.sha256_hash,
                    actual_sha256=actual_hash,
                    status="OK",
                    detail="Stored bytes match original SHA-256 file fingerprint.",
                )
            )
        else:
            mismatch_count += 1
            results.append(
                EvidenceVerifyFileItem(
                    evidence_id=ef.id,
                    original_filename=ef.original_filename,
                    expected_sha256=ef.sha256_hash,
                    actual_sha256=actual_hash,
                    status="MISMATCH",
                    detail=(
                        f"SHA-256 mismatch! Stored copy changed after upload "
                        f"(expected {ef.sha256_hash[:12]}…, got {actual_hash[:12]}…)."
                    ),
                )
            )

    all_ok = mismatch_count == 0 and missing_count == 0
    checked_at = utc_now()

    record_audit_log(
        db,
        action="evidence_integrity_verified",
        case_id=case_id,
        entity_type="investigation_case",
        entity_id=str(case_id),
        details={
            "total_files": len(results),
            "ok_count": ok_count,
            "mismatch_count": mismatch_count,
            "missing_count": missing_count,
            "all_ok": all_ok,
            "mismatched_files": [
                r.original_filename for r in results if r.status != "OK"
            ],
        },
    )
    db.commit()

    return EvidenceVerifyResponse(
        case_id=case_id,
        checked_at_utc=checked_at,
        total_files=len(results),
        ok_count=ok_count,
        mismatch_count=mismatch_count,
        missing_count=missing_count,
        all_ok=all_ok,
        files=results,
    )

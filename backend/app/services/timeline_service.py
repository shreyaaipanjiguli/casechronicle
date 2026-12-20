"""Service layer for Unified Timeline, Event Detail, Raw Source Inspection, and Invalid Records."""

import math
import uuid
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal

from fastapi import HTTPException, status
from sqlalchemy import and_, asc, desc, func, not_, or_, select
from sqlalchemy.orm import Session

from app.models.bookmark import EventBookmark
from app.models.entity import Entity, EventEntity
from app.models.event import Event
from app.models.evidence import EvidenceFile
from app.models.finding import Finding
from app.schemas.timeline import (
    EventDetailResponse,
    ExtractedIdentifiers,
    InvalidRecordItem,
    InvalidRecordsBreakdown,
    InvalidRecordsResponse,
    LinkedEntitySummary,
    OriginalRecordReference,
    RawEventInspectionResponse,
    TimelineAvailableFilters,
    TimelineEventItem,
    TimelineEvidenceOption,
    TimelineResponse,
)
from app.services.case_service import get_case_or_404
from app.core.config import get_settings
from app.services.evidence_storage import read_evidence_bytes
from app.services.parsing_service import parse_evidence_bytes
from app.utils.hashing import compute_sha256_bytes


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _get_scoped_event_and_evidence(
    db: Session,
    *,
    event_id: uuid.UUID,
    case_id: uuid.UUID | None = None,
) -> tuple[Event, EvidenceFile]:
    """Fetch an Event and verify case and evidence file ownership."""
    row = db.execute(
        select(Event, EvidenceFile)
        .join(EvidenceFile, Event.evidence_file_id == EvidenceFile.id)
        .where(Event.id == event_id)
    ).first()

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Event '{event_id}' was not found.",
        )

    event_obj, evidence_obj = row
    if event_obj.case_id != evidence_obj.case_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Event and evidence ownership mismatch.",
        )
    if case_id is not None and event_obj.case_id != case_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Event '{event_id}' does not belong to case '{case_id}'.",
        )
    return event_obj, evidence_obj


def get_case_timeline(
    db: Session,
    *,
    case_id: uuid.UUID,
    order: Literal["asc", "desc"] = "asc",
    page: int = 1,
    page_size: int = 50,
    search: str | None = None,
    evidence_file_id: uuid.UUID | None = None,
    event_type: str | None = None,
    activity_category: str | None = None,
    user: str | None = None,
    ip: str | None = None,
    device: str | None = None,
    transaction: str | None = None,
    start_utc: datetime | None = None,
    end_utc: datetime | None = None,
    timestamp_status: str | None = "valid",
    duplicate_only: bool = False,
    cross_source_only: bool = False,
    flagged_by_rule_only: bool = False,
    bookmarked_only: bool = False,
) -> TimelineResponse:
    """Query unified chronological timeline events from the database with rich filtering."""
    get_case_or_404(db, case_id)

    conditions: list[Any] = [Event.case_id == case_id]

    if timestamp_status and timestamp_status != "all":
        conditions.append(Event.timestamp_status == timestamp_status)
        if timestamp_status == "valid":
            conditions.append(Event.parse_status == "valid")
            conditions.append(Event.normalized_timestamp_utc.is_not(None))

    if evidence_file_id is not None:
        conditions.append(Event.evidence_file_id == evidence_file_id)
    if event_type:
        conditions.append(Event.event_type == event_type.strip())
    if activity_category and activity_category != "all":
        cat_keywords: dict[str, tuple[str, ...]] = {
            "login": ("login", "logout", "signin", "sign_in", "auth", "session"),
            "network": ("network", "http", "dns", "firewall", "ip", "connection", "socket", "token"),
            "file": ("file", "document", "access", "read", "write", "upload", "delete"),
            "download": ("download", "export"),
            "transaction": ("transaction", "payment", "wire", "transfer", "txn", "ledger"),
        }
        cat = activity_category.strip().lower()
        if cat in cat_keywords:
            conditions.append(
                or_(*[Event.event_type.ilike(f"%{kw}%") for kw in cat_keywords[cat]])
            )
        elif cat == "other":
            all_known = [kw for kws in cat_keywords.values() for kw in kws]
            conditions.append(
                or_(
                    Event.event_type.is_(None),
                    and_(*[not_(Event.event_type.ilike(f"%{kw}%")) for kw in all_known]),
                )
            )
    if user:
        conditions.append(Event.actor_identifier.ilike(f"%{user.strip()}%"))
    if ip:
        conditions.append(Event.source_ip.ilike(f"%{ip.strip()}%"))
    if device:
        conditions.append(Event.device_identifier.ilike(f"%{device.strip()}%"))
    if transaction:
        conditions.append(Event.transaction_id.ilike(f"%{transaction.strip()}%"))
    if duplicate_only:
        conditions.append(Event.duplicate_group_id.is_not(None))

    bookmarked_ids = set(
        db.scalars(
            select(EventBookmark.event_id).where(EventBookmark.case_id == case_id)
        ).all()
    )
    if bookmarked_only:
        if not bookmarked_ids:
            conditions.append(Event.id.is_(None))
        else:
            conditions.append(Event.id.in_(bookmarked_ids))

    if cross_source_only:
        link_rows = db.execute(
            select(EventEntity.entity_id, EventEntity.event_id, Event.evidence_file_id)
            .join(Event, EventEntity.event_id == Event.id)
            .where(EventEntity.case_id == case_id)
        ).all()
        ent_files: dict[uuid.UUID, set[uuid.UUID]] = defaultdict(set)
        ent_events: dict[uuid.UUID, set[uuid.UUID]] = defaultdict(set)
        for ent_id, ev_id, file_id in link_rows:
            ent_files[ent_id].add(file_id)
            ent_events[ent_id].add(ev_id)
        cross_ids: set[uuid.UUID] = set()
        for ent_id, files_set in ent_files.items():
            if len(files_set) >= 2:
                cross_ids.update(ent_events[ent_id])
        if not cross_ids:
            conditions.append(Event.id.is_(None))
        else:
            conditions.append(Event.id.in_(cross_ids))

    if flagged_by_rule_only:
        rule_findings = db.scalars(
            select(Finding).where(
                Finding.case_id == case_id,
                Finding.finding_type.like("pattern_rule_%"),
            )
        ).all()
        flagged_ids: set[uuid.UUID] = set()
        for rf in rule_findings:
            if rf.event_id is not None:
                flagged_ids.add(rf.event_id)
            if isinstance(rf.details_json, dict) and isinstance(
                rf.details_json.get("event_ids"), list
            ):
                for raw_id in rf.details_json["event_ids"]:
                    try:
                        flagged_ids.add(uuid.UUID(str(raw_id)))
                    except (ValueError, TypeError):
                        continue
        if not flagged_ids:
            conditions.append(Event.id.is_(None))
        else:
            conditions.append(Event.id.in_(flagged_ids))

    start_bound = _ensure_utc(start_utc)
    end_bound = _ensure_utc(end_utc)
    if start_bound is not None:
        conditions.append(Event.normalized_timestamp_utc >= start_bound)
    if end_bound is not None:
        conditions.append(Event.normalized_timestamp_utc <= end_bound)

    if search and search.strip():
        term = f"%{search.strip()}%"
        conditions.append(
            or_(
                Event.event_type.ilike(term),
                Event.actor_identifier.ilike(term),
                Event.target_identifier.ilike(term),
                Event.source_ip.ilike(term),
                Event.device_identifier.ilike(term),
                Event.transaction_id.ilike(term),
                Event.external_event_id.ilike(term),
                Event.summary.ilike(term),
                Event.raw_timestamp.ilike(term),
            )
        )

    total = db.scalar(select(func.count(Event.id)).where(*conditions)) or 0
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1

    sort_fn = asc if order == "asc" else desc
    stmt = (
        select(Event, EvidenceFile.original_filename)
        .join(EvidenceFile, Event.evidence_file_id == EvidenceFile.id)
        .where(*conditions)
        .order_by(
            sort_fn(Event.normalized_timestamp_utc),
            asc(Event.evidence_file_id),
            asc(Event.record_index),
        )
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    rows = db.execute(stmt).all()

    items = [
        TimelineEventItem(
            id=ev.id,
            case_id=ev.case_id,
            evidence_file_id=ev.evidence_file_id,
            source_filename=filename,
            record_index=ev.record_index,
            raw_timestamp=ev.raw_timestamp,
            normalized_timestamp_utc=ev.normalized_timestamp_utc,
            source_timezone_used=ev.source_timezone_used,
            timestamp_status=ev.timestamp_status,
            parse_status=ev.parse_status,
            external_event_id=ev.external_event_id,
            event_type=ev.event_type,
            actor_identifier=ev.actor_identifier,
            target_identifier=ev.target_identifier,
            source_ip=ev.source_ip,
            device_identifier=ev.device_identifier,
            transaction_id=ev.transaction_id,
            summary=ev.summary,
            duplicate_group_id=ev.duplicate_group_id,
            is_bookmarked=(ev.id in bookmarked_ids),
        )
        for ev, filename in rows
    ]

    # Genuine available filters derived from database rows
    evidence_rows = db.execute(
        select(EvidenceFile.id, EvidenceFile.original_filename)
        .where(EvidenceFile.case_id == case_id)
        .order_by(EvidenceFile.original_filename.asc())
    ).all()
    event_type_rows = db.scalars(
        select(Event.event_type)
        .where(Event.case_id == case_id, Event.event_type.is_not(None))
        .distinct()
        .order_by(Event.event_type.asc())
    ).all()

    return TimelineResponse(
        case_id=case_id,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
        order=order,
        available_filters=TimelineAvailableFilters(
            evidence_files=[
                TimelineEvidenceOption(id=eid, original_filename=ename)
                for eid, ename in evidence_rows
            ],
            event_types=[str(et) for et in event_type_rows if et],
        ),
        items=items,
    )


def get_event_detail(
    db: Session,
    *,
    event_id: uuid.UUID,
    case_id: uuid.UUID | None = None,
) -> EventDetailResponse:
    """Return full event details, extracted identifiers, and original record reference."""
    event_obj, evidence_obj = _get_scoped_event_and_evidence(
        db, event_id=event_id, case_id=case_id
    )

    entity_rows = db.execute(
        select(Entity, EventEntity.role)
        .join(EventEntity, EventEntity.entity_id == Entity.id)
        .where(EventEntity.event_id == event_obj.id)
        .order_by(Entity.entity_type.asc(), Entity.identifier_value.asc())
    ).all()

    return EventDetailResponse(
        id=event_obj.id,
        case_id=event_obj.case_id,
        evidence_file_id=event_obj.evidence_file_id,
        source_filename=evidence_obj.original_filename,
        record_index=event_obj.record_index,
        raw_timestamp=event_obj.raw_timestamp,
        normalized_timestamp_utc=event_obj.normalized_timestamp_utc,
        source_timezone_used=event_obj.source_timezone_used,
        timestamp_status=event_obj.timestamp_status,
        parse_status=event_obj.parse_status,
        parse_error=event_obj.parse_error,
        event_type=event_obj.event_type,
        extracted_identifiers=ExtractedIdentifiers(
            user=event_obj.actor_identifier,
            target=event_obj.target_identifier,
            ip=event_obj.source_ip,
            device=event_obj.device_identifier,
            transaction=event_obj.transaction_id,
            event_id=event_obj.external_event_id,
        ),
        summary=event_obj.summary,
        duplicate_group_id=event_obj.duplicate_group_id,
        original_record_reference=OriginalRecordReference(
            evidence_file_id=evidence_obj.id,
            original_filename=evidence_obj.original_filename,
            sha256_hash=evidence_obj.sha256_hash,
            record_index=event_obj.record_index,
        ),
        linked_entities=[
            LinkedEntitySummary(
                entity_id=entity.id,
                entity_type=entity.entity_type,
                identifier_value=entity.identifier_value,
                role=role,
                event_count=entity.event_count,
            )
            for entity, role in entity_rows
        ],
    )


def get_event_raw_source(
    db: Session,
    *,
    event_id: uuid.UUID,
    case_id: uuid.UUID | None = None,
) -> RawEventInspectionResponse:
    """
    Return the untouched original parsed record associated with an event.

    Reads directly from the preserved evidence file on disk (verifying SHA-256)
    rather than reconstructing from normalized columns.
    """
    event_obj, evidence_obj = _get_scoped_event_and_evidence(
        db, event_id=event_id, case_id=case_id
    )

    raw_record: dict[str, Any] | None = None
    verification = "immutable_snapshot_fallback"

    try:
        raw_bytes = read_evidence_bytes(evidence_obj.stored_path, get_settings())
    except FileNotFoundError:
        raw_bytes = None

    if raw_bytes is not None:
        disk_sha = compute_sha256_bytes(raw_bytes)
        if disk_sha != evidence_obj.sha256_hash:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=(
                    f"Integrity check failed for preserved evidence '{evidence_obj.original_filename}': "
                    "stored bytes SHA-256 does not match registered digest."
                ),
            )
        parsed = parse_evidence_bytes(raw_bytes, file_format=evidence_obj.file_format)
        matched = next(
            (rec for rec in parsed.records if rec.record_index == event_obj.record_index),
            None,
        )
        if matched is not None:
            raw_record = matched.raw_record
            verification = "preserved_file_sha256_verified"

    if raw_record is None:
        raw_record = dict(event_obj.raw_record_json)

    return RawEventInspectionResponse(
        event_id=event_obj.id,
        case_id=event_obj.case_id,
        evidence_file_id=evidence_obj.id,
        original_filename=evidence_obj.original_filename,
        evidence_sha256=evidence_obj.sha256_hash,
        record_index=event_obj.record_index,
        raw_timestamp=event_obj.raw_timestamp,
        source_verification=verification,
        raw_record=raw_record,
    )


def get_case_invalid_records(
    db: Session,
    *,
    case_id: uuid.UUID,
    page: int = 1,
    page_size: int = 50,
    parse_status: str | None = None,
    evidence_file_id: uuid.UUID | None = None,
) -> InvalidRecordsResponse:
    """Return all quarantined/invalid records for a case with counts by failure reason."""
    get_case_or_404(db, case_id)

    base_conditions: list[Any] = [
        Event.case_id == case_id,
        or_(Event.timestamp_status != "valid", Event.parse_status != "valid"),
    ]
    if evidence_file_id is not None:
        base_conditions.append(Event.evidence_file_id == evidence_file_id)

    # Breakdown across all invalid records matching case (+ optional evidence filter)
    all_status_rows = db.execute(
        select(Event.parse_status, Event.timestamp_status).where(*base_conditions)
    ).all()

    missing_ts = sum(
        1 for p, t in all_status_rows if p == "missing_timestamp" or t == "missing"
    )
    invalid_ts = sum(
        1 for p, t in all_status_rows if p == "invalid_timestamp" or (t == "invalid" and p != "invalid_record")
    )
    tz_req = sum(
        1 for p, t in all_status_rows if p == "timezone_required" or t == "timezone_required"
    )
    ambig_dst = sum(
        1 for p, t in all_status_rows if p == "ambiguous_dst" or t == "ambiguous_dst"
    )
    nonexist_dst = sum(
        1 for p, t in all_status_rows if p == "nonexistent_dst" or t == "nonexistent_dst"
    )
    structural = sum(1 for p, _ in all_status_rows if p == "invalid_record")

    filtered_conditions = list(base_conditions)
    if parse_status and parse_status != "all":
        filtered_conditions.append(Event.parse_status == parse_status)

    total = db.scalar(select(func.count(Event.id)).where(*filtered_conditions)) or 0
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1

    stmt = (
        select(Event, EvidenceFile.original_filename)
        .join(EvidenceFile, Event.evidence_file_id == EvidenceFile.id)
        .where(*filtered_conditions)
        .order_by(asc(Event.evidence_file_id), asc(Event.record_index))
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    rows = db.execute(stmt).all()

    return InvalidRecordsResponse(
        case_id=case_id,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
        breakdown=InvalidRecordsBreakdown(
            missing_timestamps=missing_ts,
            invalid_timestamps=invalid_ts,
            timezone_required=tz_req,
            ambiguous_dst=ambig_dst,
            nonexistent_dst=nonexist_dst,
            structural_errors=structural,
        ),
        items=[
            InvalidRecordItem(
                event_id=ev.id,
                case_id=ev.case_id,
                evidence_file_id=ev.evidence_file_id,
                source_filename=filename,
                record_index=ev.record_index,
                raw_timestamp=ev.raw_timestamp,
                timestamp_status=ev.timestamp_status,
                parse_status=ev.parse_status,
                parse_error=ev.parse_error,
                raw_record=ev.raw_record_json,
            )
            for ev, filename in rows
        ],
    )

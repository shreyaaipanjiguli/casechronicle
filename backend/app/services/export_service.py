"""Export service for filtered chronological timeline events (CSV and JSON)."""

import csv
import io
import json
import uuid
from datetime import datetime, timezone
from typing import Literal

from sqlalchemy.orm import Session

from app.services.audit_service import record_audit_log
from app.services.case_service import get_case_or_404
from app.services.timeline_service import get_case_timeline


def export_filtered_timeline(
    db: Session,
    *,
    case_id: uuid.UUID,
    export_format: Literal["csv", "json"] = "csv",
    order: Literal["asc", "desc"] = "asc",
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
) -> tuple[bytes, str, str]:
    """Export filtered timeline events up to 5,000 rows as CSV or JSON bytes."""
    case = get_case_or_404(db, case_id)

    tl = get_case_timeline(
        db,
        case_id=case_id,
        order=order,
        page=1,
        page_size=5000,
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

    safe_ref = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in case.case_number)
    timestamp_slug = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")

    record_audit_log(
        db,
        action="timeline_exported",
        case_id=case.id,
        entity_type="investigation_case",
        entity_id=str(case.id),
        details={
            "format": export_format,
            "exported_count": len(tl.items),
            "total_matching": tl.total,
        },
    )
    db.commit()

    if export_format == "json":
        payload = {
            "case_number": case.case_number,
            "case_title": case.title,
            "total_matching": tl.total,
            "exported_count": len(tl.items),
            "events": [item.model_dump(mode="json") for item in tl.items],
        }
        return (
            json.dumps(payload, indent=2).encode("utf-8"),
            "application/json; charset=utf-8",
            f"casechronicle_{safe_ref}_timeline_{timestamp_slug}.json",
        )

    buf = io.StringIO(newline="")
    writer = csv.writer(buf)
    writer.writerow(
        [
            "event_id",
            "normalized_timestamp_utc",
            "raw_timestamp",
            "source_timezone_used",
            "source_filename",
            "record_index",
            "event_type",
            "user_or_account",
            "ip_address",
            "device",
            "transaction_id",
            "target",
            "duplicate_group_id",
            "is_bookmarked",
            "summary",
        ]
    )
    for ev in tl.items:
        writer.writerow(
            [
                str(ev.id),
                ev.normalized_timestamp_utc.isoformat() if ev.normalized_timestamp_utc else "",
                ev.raw_timestamp or "",
                ev.source_timezone_used or "",
                ev.source_filename,
                ev.record_index,
                ev.event_type or "",
                ev.actor_identifier or "",
                ev.source_ip or "",
                ev.device_identifier or "",
                ev.transaction_id or "",
                ev.target_identifier or "",
                ev.duplicate_group_id or "",
                "yes" if ev.is_bookmarked else "no",
                ev.summary or "",
            ]
        )

    return (
        buf.getvalue().encode("utf-8-sig"),
        "text/csv; charset=utf-8",
        f"casechronicle_{safe_ref}_timeline_{timestamp_slug}.csv",
    )

"""ReportLab PDF investigation report generator grounded strictly in database records."""

import io
import json
import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Literal
from xml.sax.saxutils import escape

from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.shapes import Drawing, String as DrawingString
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from sqlalchemy import asc, select
from sqlalchemy.orm import Session

from app.models.audit import AuditLog
from app.models.bookmark import EventBookmark
from app.models.entity import Entity, EventEntity
from app.models.event import Event
from app.models.evidence import EvidenceFile
from app.models.finding import Finding
from app.models.mapping import FieldMapping
from app.services.audit_service import record_audit_log
from app.services.case_service import get_case_or_404
from app.services.rules_service import get_effective_thresholds

NAVY_DARK = colors.HexColor("#1E1B4B")
NAVY_MID = colors.HexColor("#4338CA")
SLATE_TEXT = colors.HexColor("#334155")
MUTED_TEXT = colors.HexColor("#64748B")
BG_LIGHT = colors.HexColor("#F8FAFC")
BG_HEADER = colors.HexColor("#EEF2FF")
BORDER_COLOR = colors.HexColor("#CBD5E1")
WARN_BG = colors.HexColor("#FEF3C7")
WARN_TEXT = colors.HexColor("#92400E")


@dataclass(slots=True)
class GeneratedPdfReport:
    """Generated PDF binary payload and metadata."""

    report_id: str
    filename: str
    generated_at_utc: datetime
    pdf_bytes: bytes


def _fmt_dt(dt: datetime | None) -> str:
    if dt is None:
        return "—"
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt.strftime("%Y-%m-%d %H:%M:%S UTC")


def _fmt_bytes(size_bytes: int | None) -> str:
    if size_bytes is None:
        return "—"
    if size_bytes < 1024:
        return f"{size_bytes} B"
    if size_bytes < 1024 * 1024:
        return f"{size_bytes / 1024:.1f} KB"
    return f"{size_bytes / (1024 * 1024):.2f} MB"


def _p(text: Any, style: ParagraphStyle) -> Paragraph:
    """Escape XML special characters safely before constructing a ReportLab Paragraph."""
    raw = "—" if text is None or str(text).strip() == "" else str(text)
    safe = escape(raw).replace("\n", "<br/>")
    return Paragraph(safe, style)


def _sanitize_audit_details(details: dict[str, Any] | None) -> str:
    """Render audit metadata safely without exposing filesystem paths or secrets."""
    if not details:
        return "—"
    sanitized: dict[str, Any] = {}
    blocked_keys = {"stored_path", "secret", "password", "token", "api_key", "database_url"}
    for k, v in details.items():
        if str(k).lower() in blocked_keys:
            continue
        sanitized[str(k)] = v
    text = json.dumps(sanitized, default=str)
    if len(text) > 260:
        return text[:257] + "..."
    return text


def _build_styles() -> dict[str, ParagraphStyle]:
    base = getSampleStyleSheet()
    return {
        "cover_kicker": ParagraphStyle(
            "CoverKicker",
            parent=base["Normal"],
            fontName="Helvetica-Bold",
            fontSize=9,
            textColor=NAVY_MID,
            spaceAfter=6,
        ),
        "cover_title": ParagraphStyle(
            "CoverTitle",
            parent=base["Title"],
            fontName="Helvetica-Bold",
            fontSize=20,
            leading=25,
            textColor=NAVY_DARK,
            alignment=0,
            spaceAfter=10,
        ),
        "h1": ParagraphStyle(
            "SectionH1",
            parent=base["Heading2"],
            fontName="Helvetica-Bold",
            fontSize=12.5,
            leading=16,
            textColor=NAVY_DARK,
            spaceBefore=14,
            spaceAfter=6,
        ),
        "h2": ParagraphStyle(
            "SectionH2",
            parent=base["Heading3"],
            fontName="Helvetica-Bold",
            fontSize=10.5,
            leading=14,
            textColor=NAVY_MID,
            spaceBefore=10,
            spaceAfter=4,
        ),
        "body": ParagraphStyle(
            "BodyTextCC",
            parent=base["Normal"],
            fontName="Helvetica",
            fontSize=8.8,
            leading=12.5,
            textColor=SLATE_TEXT,
            spaceAfter=5,
        ),
        "notice": ParagraphStyle(
            "NoticeBox",
            parent=base["Normal"],
            fontName="Helvetica-Bold",
            fontSize=8.5,
            leading=12,
            textColor=WARN_TEXT,
        ),
        "th": ParagraphStyle(
            "TableHeader",
            parent=base["Normal"],
            fontName="Helvetica-Bold",
            fontSize=7.8,
            leading=10,
            textColor=NAVY_DARK,
        ),
        "td": ParagraphStyle(
            "TableCell",
            parent=base["Normal"],
            fontName="Helvetica",
            fontSize=7.6,
            leading=10,
            textColor=SLATE_TEXT,
            wordWrap="CJK",
        ),
        "mono": ParagraphStyle(
            "TableMono",
            parent=base["Normal"],
            fontName="Courier",
            fontSize=7.0,
            leading=9.5,
            textColor=SLATE_TEXT,
            wordWrap="CJK",
        ),
    }


def _styled_table(
    rows: list[list[Any]],
    col_widths: list[float],
    *,
    repeat_rows: int = 1,
) -> Table:
    table = Table(rows, colWidths=col_widths, repeatRows=repeat_rows)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), BG_HEADER),
                ("TEXTCOLOR", (0, 0), (-1, 0), NAVY_DARK),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_COLOR),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, BG_LIGHT]),
            ]
        )
    )
    return table


def _callout_box(text: str, style: ParagraphStyle, bg: colors.Color = WARN_BG) -> Table:
    box = Table([[_p(text, style)]], colWidths=[532])
    box.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), bg),
                ("BOX", (0, 0), (-1, -1), 0.6, BORDER_COLOR),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    return box


def _build_hourly_activity_chart(valid_events: list[Event]) -> Drawing | None:
    """Create a ReportLab bar chart showing UTC event counts across hours 00-23."""
    if not valid_events:
        return None
    hour_counts = [0] * 24
    for ev in valid_events:
        if ev.normalized_timestamp_utc is None:
            continue
        dt = ev.normalized_timestamp_utc
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        else:
            dt = dt.astimezone(timezone.utc)
        hour_counts[dt.hour] += 1

    drawing = Drawing(510, 145)
    drawing.add(
        DrawingString(
            0,
            132,
            "Activity by Hour of Day (UTC, 00:00 - 23:00)",
            fontName="Helvetica-Bold",
            fontSize=9,
            fillColor=NAVY_DARK,
        )
    )
    chart = VerticalBarChart()
    chart.x = 28
    chart.y = 22
    chart.height = 95
    chart.width = 470
    chart.data = [hour_counts]
    chart.bars[0].fillColor = NAVY_MID
    chart.bars[0].strokeColor = NAVY_DARK
    chart.valueAxis.valueMin = 0
    chart.valueAxis.valueStep = max(1, (max(hour_counts) + 3) // 4)
    chart.valueAxis.labels.fontSize = 7
    chart.categoryAxis.categoryNames = [f"{h:02d}" for h in range(24)]
    chart.categoryAxis.labels.fontSize = 6.5
    drawing.add(chart)
    return drawing


def generate_case_pdf_report(
    db: Session,
    *,
    case_id: uuid.UUID,
    timeline_limit: int = 200,
    report_mode: Literal["full", "short"] = "full",
) -> GeneratedPdfReport:
    """Build a complete, traceable ReportLab PDF investigation report from real DB records."""
    case = get_case_or_404(db, case_id)
    generated_at = datetime.now(timezone.utc)
    report_id = f"RPT-{generated_at.strftime('%Y%m%d')}-{uuid.uuid4().hex[:8].upper()}"

    evidence_files = list(
        db.scalars(
            select(EvidenceFile)
            .where(EvidenceFile.case_id == case.id)
            .order_by(asc(EvidenceFile.uploaded_at), asc(EvidenceFile.original_filename))
        ).all()
    )
    evidence_map = {ef.id: ef for ef in evidence_files}

    all_events = list(
        db.scalars(
            select(Event)
            .where(Event.case_id == case.id)
            .order_by(
                asc(Event.normalized_timestamp_utc),
                asc(Event.evidence_file_id),
                asc(Event.record_index),
            )
        ).all()
    )

    valid_events = [
        ev
        for ev in all_events
        if ev.timestamp_status == "valid"
        and ev.parse_status == "valid"
        and ev.normalized_timestamp_utc is not None
    ]
    quarantined_events = [
        ev for ev in all_events if ev.timestamp_status != "valid" or ev.parse_status != "valid"
    ]

    # Duplicate groups
    dup_groups: dict[str, list[Event]] = defaultdict(list)
    for ev in all_events:
        if ev.duplicate_group_id:
            dup_groups[ev.duplicate_group_id].append(ev)

    entities = list(
        db.scalars(
            select(Entity)
            .where(Entity.case_id == case.id)
            .order_by(Entity.event_count.desc(), asc(Entity.entity_type), asc(Entity.identifier_value))
        ).all()
    )

    entity_links = db.execute(
        select(EventEntity.entity_id, Event, EvidenceFile.original_filename, EventEntity.role)
        .join(Event, EventEntity.event_id == Event.id)
        .join(EvidenceFile, Event.evidence_file_id == EvidenceFile.id)
        .where(EventEntity.case_id == case.id)
        .order_by(asc(Event.normalized_timestamp_utc), asc(Event.record_index))
    ).all()

    events_by_entity: dict[uuid.UUID, list[tuple[Event, str, str]]] = defaultdict(list)
    for ent_id, ev_obj, fname, role in entity_links:
        events_by_entity[ent_id].append((ev_obj, fname, role))

    cross_source_entities = sum(
        1
        for ent in entities
        if len({fname for _, fname, _ in events_by_entity.get(ent.id, [])}) >= 2
    )

    findings = list(
        db.scalars(
            select(Finding)
            .where(Finding.case_id == case.id)
            .order_by(asc(Finding.created_at), asc(Finding.title))
        ).all()
    )

    bookmarks = db.execute(
        select(EventBookmark, Event)
        .join(Event, EventBookmark.event_id == Event.id)
        .where(EventBookmark.case_id == case.id)
        .order_by(asc(Event.normalized_timestamp_utc), asc(EventBookmark.created_at))
    ).all()

    mappings_by_file: dict[uuid.UUID, FieldMapping] = {
        fm.evidence_file_id: fm
        for fm in db.scalars(
            select(FieldMapping)
            .join(EvidenceFile, FieldMapping.evidence_file_id == EvidenceFile.id)
            .where(EvidenceFile.case_id == case.id)
        ).all()
    }
    thresholds = get_effective_thresholds(case)

    # Record PDF generation in AuditLog before rendering Audit History (flush only; commit after build)
    record_audit_log(
        db,
        action="report_pdf_generated",
        case_id=case.id,
        entity_type="investigation_case",
        entity_id=str(case.id),
        details={
            "report_id": report_id,
            "report_mode": report_mode,
            "evidence_files_count": len(evidence_files),
            "timeline_events_included": min(len(valid_events), timeline_limit),
            "timeline_events_total": len(valid_events),
            "quarantined_records_count": len(quarantined_events),
            "findings_count": len(findings),
            "bookmarks_count": len(bookmarks),
        },
    )
    db.flush()

    audit_logs = list(
        db.scalars(
            select(AuditLog)
            .where(AuditLog.case_id == case.id)
            .order_by(asc(AuditLog.created_at))
        ).all()
    )

    # Quarantine breakdown
    missing_ts = sum(
        1 for e in quarantined_events if e.parse_status == "missing_timestamp" or e.timestamp_status == "missing"
    )
    invalid_ts = sum(
        1
        for e in quarantined_events
        if e.parse_status == "invalid_timestamp"
        or (e.timestamp_status == "invalid" and e.parse_status != "invalid_record")
    )
    tz_req = sum(
        1 for e in quarantined_events if e.parse_status == "timezone_required" or e.timestamp_status == "timezone_required"
    )
    ambig_dst = sum(
        1 for e in quarantined_events if e.parse_status == "ambiguous_dst" or e.timestamp_status == "ambiguous_dst"
    )
    nonexist_dst = sum(
        1 for e in quarantined_events if e.parse_status == "nonexistent_dst" or e.timestamp_status == "nonexistent_dst"
    )
    structural_err = sum(1 for e in quarantined_events if e.parse_status == "invalid_record")

    # Build PDF
    buffer = io.BytesIO()
    styles = _build_styles()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        leftMargin=40,
        rightMargin=40,
        topMargin=46,
        bottomMargin=46,
        title=f"CaseChronicle Report — {case.case_number}",
        author="CaseChronicle",
    )

    story: list[Any] = []

    # A. Report Cover & Executive Summary + Table of Contents
    story.append(_p(f"CASECHRONICLE · INVESTIGATION REPORT ({report_mode.upper()})", styles["cover_kicker"]))
    story.append(_p(f"Investigation Summary: {case.title}", styles["cover_title"]))
    story.append(
        _p(
            "From scattered digital records to one clear investigation timeline.",
            styles["body"],
        )
    )
    story.append(
        _callout_box(
            "PROTOTYPE INVESTIGATION REPORT: This document is generated by CaseChronicle, "
            "an evidence-grounded investigation support prototype, and is NOT a certified forensic examination.",
            styles["notice"],
        )
    )
    story.append(Spacer(1, 8))

    if report_mode == "full":
        toc_text = (
            "Table of Contents:  "
            "A. Executive Summary  |  B. Investigation Overview & Activity Chart  |  "
            "C. Evidence Inventory  |  D. Methodology, Assumptions & Rule Settings  |  "
            "E. Chronological Timeline  |  F. Shared Details  |  G. Duplicate Candidates  |  "
            "H. Key Events & Findings Review  |  I. Data Quality & Integrity Verification  |  "
            "J. Activity History  |  K. Limitations, Glossary & Disclaimer"
        )
        story.append(_p(toc_text, styles["td"]))
        story.append(Spacer(1, 6))

    cover_rows = [
        [_p("Investigation Detail", styles["th"]), _p("Value", styles["th"])],
        [_p("Report Identifier", styles["td"]), _p(report_id, styles["mono"])],
        [_p("Generated (UTC)", styles["td"]), _p(_fmt_dt(generated_at), styles["mono"])],
        [_p("Case Reference", styles["td"]), _p(case.case_number, styles["mono"])],
        [_p("Case ID (UUID)", styles["td"]), _p(str(case.id), styles["mono"])],
        [_p("Investigation Status", styles["td"]), _p(case.status.replace("_", " "), styles["td"])],
        [_p("Default Timezone", styles["td"]), _p(case.default_timezone, styles["mono"])],
        [_p("Description", styles["td"]), _p(case.description or "No description provided.", styles["td"])],
    ]
    story.append(_styled_table(cover_rows, [145, 387]))
    story.append(Spacer(1, 12))

    # B. Investigation Summary & Overview
    story.append(_p("B. Investigation Summary & Investigation Overview", styles["h1"]))
    min_ts = valid_events[0].normalized_timestamp_utc if valid_events else None
    max_ts = valid_events[-1].normalized_timestamp_utc if valid_events else None
    date_range_str = (
        f"{_fmt_dt(min_ts)} to {_fmt_dt(max_ts)}"
        if min_ts and max_ts
        else "N/A (no timeline events organized yet)"
    )

    overview_rows = [
        [_p("What Was Measured", styles["th"]), _p("Verified Count / Value", styles["th"])],
        [_p("Created / Last Updated (UTC)", styles["td"]), _p(f"{_fmt_dt(case.created_at)} / {_fmt_dt(case.updated_at)}", styles["mono"])],
        [_p("Uploaded Files", styles["td"]), _p(str(len(evidence_files)), styles["td"])],
        [_p("Total Records Read", styles["td"]), _p(str(len(all_events)), styles["td"])],
        [_p("Events Organized in Timeline", styles["td"]), _p(str(len(valid_events)), styles["td"])],
        [_p("Records Needing Attention", styles["td"]), _p(str(len(quarantined_events)), styles["td"])],
        [_p("Shared Details Found", styles["td"]), _p(f"{len(entities)} total ({cross_source_entities} across multiple files)", styles["td"])],
        [_p("Repeated Activity Groups", styles["td"]), _p(f"{len(dup_groups)} group(s)", styles["td"])],
        [_p("Key Events Bookmarked", styles["td"]), _p(str(len(bookmarks)), styles["td"])],
        [_p("Insights & Findings", styles["td"]), _p(str(len(findings)), styles["td"])],
        [_p("Activity Date Range (UTC)", styles["td"]), _p(date_range_str, styles["mono"])],
    ]
    story.append(_styled_table(overview_rows, [205, 327]))

    hourly_chart = _build_hourly_activity_chart(valid_events)
    if hourly_chart is not None:
        story.append(Spacer(1, 10))
        story.append(hourly_chart)

    # C. Uploaded Files (Evidence Inventory)
    story.append(_p("C. Uploaded Files (Evidence Inventory)", styles["h1"]))
    story.append(
        _p(
            "Your original files are safely preserved without modification. Each SHA-256 digital fingerprint "
            "below verifies whether the stored file copy inside CaseChronicle has changed; it does not "
            "independently establish authenticity, original acquisition history, or legal chain of custody.",
            styles["body"],
        )
    )
    if not evidence_files:
        story.append(_p("No evidence files have been uploaded to this case.", styles["body"]))
    else:
        ev_rows: list[list[Any]] = [
            [
                _p("Filename & File ID", styles["th"]),
                _p("Format / Size / Uploaded (UTC)", styles["th"]),
                _p("Digital Fingerprint (SHA-256)", styles["th"]),
                _p("Status & Records", styles["th"]),
            ]
        ]
        for ef in evidence_files:
            ev_rows.append(
                [
                    _p(f"{ef.original_filename}\nID: {ef.id}", styles["td"]),
                    _p(
                        f"{ef.file_format.upper()} · {_fmt_bytes(ef.file_size_bytes)}\n{_fmt_dt(ef.uploaded_at)}",
                        styles["td"],
                    ),
                    _p(ef.sha256_hash, styles["mono"]),
                    _p(
                        f"{ef.upload_status.replace('_', ' ')}\n{ef.total_records} total ({ef.valid_records} organized / {ef.invalid_records} needing attention)",
                        styles["td"],
                    ),
                ]
            )
        story.append(_styled_table(ev_rows, [145, 112, 165, 110]))

    # D. How Records Were Organized (Methodology)
    story.append(_p("D. Evidence Integrity & Technical Methodology", styles["h1"]))
    methodology_points = [
        "1. Reading Files Safely (CSV & JSON Parsing): Uploaded UTF-8/UTF-8 BOM CSV files (with headers) and JSON files (arrays of objects or single objects) are read deterministically without changing original bytes. Each record keeps its 1-based row number and untouched original snapshot.",
        "2. Confirming What Columns Mean (Field Mapping): Automated synonym suggestions are advisory only. Records are organized only after a user confirms the date/time column and any optional columns.",
        "3. Timezone & UTC Alignment: Dates and times are parsed via python-dateutil and zoneinfo. Explicit UTC offsets (like Z or +05:30) are respected directly. Dates without an offset never guess a timezone silently and require the user to select the original timezone.",
        "4. Preserving Records Needing Attention: Missing dates, unreadable date formats, timezone-required dates, ambiguous DST times, nonexistent DST times, and structural row mismatches are never silently deleted—all are preserved separately for review.",
        "5. Finding Shared Details (Exact Identifier Matching): Extracted details (user/account, target, IP address, device, transaction reference) are matched only on exact normalized values. No assumptions about human identity are made.",
        "6. Spotting Repeated Activity (Duplicate Fingerprinting): Events with identical UTC time, activity type, and details receive a deterministic DUP-<hash> marker for review and are never automatically deleted.",
        "7. Keeping Investigator Notes: Findings use deterministic fingerprints so re-analyzing preserves existing review statuses and investigator notes.",
    ]
    for pt in methodology_points:
        story.append(_p(pt, styles["body"]))

    recorded_assumptions: list[str] = []
    for entry in audit_logs:
        if entry.action == "quick_import_completed" and isinstance(entry.details_json, dict):
            fname = entry.details_json.get("filename") or "uploaded file"
            for item in entry.details_json.get("assumptions") or []:
                recorded_assumptions.append(f"{fname}: {item}")
    if recorded_assumptions:
        story.append(_p("Recorded Import Assumptions:", styles["h2"]))
        for item in recorded_assumptions[:40]:
            story.append(_p(f"- {item}", styles["body"]))

    clock_offsets: list[str] = []
    for ef in evidence_files:
        fm = mappings_by_file.get(ef.id)
        if fm and fm.clock_offset_seconds:
            mins = fm.clock_offset_seconds / 60.0
            direction = "added" if fm.clock_offset_seconds > 0 else "subtracted"
            clock_offsets.append(
                f"{ef.original_filename}: Clock offset correction applied ({fm.clock_offset_seconds:+d}s / {abs(mins):.1f}m {direction} after UTC conversion; raw timestamps unchanged)."
            )
    if clock_offsets:
        story.append(_p("Confirmed Clock Offset Corrections:", styles["h2"]))
        for co in clock_offsets:
            story.append(_p(f"- {co}", styles["body"]))

    story.append(_p("Pattern Rule Thresholds Applied (R1–R8):", styles["h2"]))
    th_dump = thresholds.model_dump()
    rule_cfg_text = (
        f"R1 >= {th_dump['many_addresses_min_ips']} IPs in {th_dump['many_addresses_window_minutes']}m  |  "
        f"R2 >= {th_dump['shared_device_min_accounts']} accounts in {th_dump['shared_device_window_minutes']}m  |  "
        f"R3 login lookback {th_dump['txn_without_login_lookback_hours']}h  |  "
        f"R4 after-logout {'enabled' if th_dump['activity_after_logout_enabled'] else 'disabled'}  |  "
        f"R5 >= {th_dump['burst_min_events']} events in {th_dump['burst_window_minutes']}m  |  "
        f"R6 quiet gap >= {th_dump['quiet_gap_hours']}h  |  "
        f"R7 work hours {th_dump['work_hours_start']:02d}:00-{th_dump['work_hours_end']:02d}:00 ({case.default_timezone})  |  "
        f"R8 access->download {th_dump['access_download_window_minutes']}m"
    )
    story.append(_p(rule_cfg_text, styles["body"]))

    effective_limit = min(timeline_limit, 30) if report_mode == "short" else timeline_limit

    # E. Chronological Timeline
    story.append(PageBreak())
    story.append(_p("E. Chronological Timeline (Unified Chronological Timeline, UTC)", styles["h1"]))
    total_valid = len(valid_events)
    if total_valid == 0:
        story.append(_p("No valid normalized timeline events exist for this case.", styles["body"]))
    else:
        shown_events = valid_events[:effective_limit]
        if total_valid > effective_limit:
            story.append(
                _callout_box(
                    f"TIMELINE TRUNCATION DISCLOSURE: This PDF displays the earliest {effective_limit} "
                    f"of {total_valid} normalized timeline events due to report length limits ({report_mode} mode). "
                    f"The remaining {total_valid - effective_limit} event(s) remain preserved in CaseChronicle "
                    f"and are accessible via the paginated Timeline API.",
                    styles["notice"],
                )
            )
            story.append(Spacer(1, 6))
        else:
            story.append(
                _p(
                    f"All {total_valid} normalized timeline event(s) are included below in ascending UTC chronological order.",
                    styles["body"],
                )
            )

        tl_rows: list[list[Any]] = [
            [
                _p("UTC Timestamp & Raw", styles["th"]),
                _p("Source & Row", styles["th"]),
                _p("Event Type", styles["th"]),
                _p("Identifiers", styles["th"]),
                _p("Summary / Flags", styles["th"]),
            ]
        ]
        for ev in shown_events:
            src_name = evidence_map[ev.evidence_file_id].original_filename if ev.evidence_file_id in evidence_map else str(ev.evidence_file_id)
            idents: list[str] = []
            if ev.actor_identifier:
                idents.append(f"user: {ev.actor_identifier}")
            if ev.target_identifier:
                idents.append(f"target: {ev.target_identifier}")
            if ev.source_ip:
                idents.append(f"ip: {ev.source_ip}")
            if ev.device_identifier:
                idents.append(f"dev: {ev.device_identifier}")
            if ev.transaction_id:
                idents.append(f"txn: {ev.transaction_id}")
            summary_parts: list[str] = []
            if ev.summary:
                summary_parts.append(ev.summary)
            if ev.duplicate_group_id:
                summary_parts.append(f"[{ev.duplicate_group_id}]")

            tl_rows.append(
                [
                    _p(f"{_fmt_dt(ev.normalized_timestamp_utc)}\nRaw: {ev.raw_timestamp or '—'}", styles["mono"]),
                    _p(f"{src_name}\nRow #{ev.record_index}", styles["td"]),
                    _p(ev.event_type or "—", styles["td"]),
                    _p("\n".join(idents) if idents else "—", styles["td"]),
                    _p(" ".join(summary_parts) if summary_parts else "—", styles["td"]),
                ]
            )
        story.append(_styled_table(tl_rows, [118, 95, 72, 117, 130]))

    # F. Shared Details & Correlations
    story.append(_p("F. Shared Details & Correlations", styles["h1"]))
    story.append(
        _p(
            "Important Notice: Shared details below show exact matches across records (such as the same IP address, "
            "device, account, or transaction reference). Shared details are investigative leads only and do NOT "
            "prove common ownership, human identity, or attribution.",
            styles["body"],
        )
    )
    if not entities:
        story.append(_p("No correlated identifier entities have been generated for this case.", styles["body"]))
    else:
        ent_rows: list[list[Any]] = [
            [
                _p("Type & Value", styles["th"]),
                _p("Evidence Sources", styles["th"]),
                _p("Linked Events & Grouping Explanation", styles["th"]),
            ]
        ]
        for ent in entities:
            linked = events_by_entity.get(ent.id, [])
            sources = sorted({fname for _, fname, _ in linked})
            refs = [f"{fname} #{ev_obj.record_index} ({role})" for ev_obj, fname, role in linked[:12]]
            if len(linked) > 12:
                refs.append(f"... (+{len(linked) - 12} more)")
            explanation = (
                f"Grouped because {ent.event_count} event(s) share exact normalized "
                f"{ent.entity_type} identifier '{ent.display_label or ent.identifier_value}'."
            )
            ent_rows.append(
                [
                    _p(f"{ent.entity_type}: {ent.display_label or ent.identifier_value}", styles["td"]),
                    _p(", ".join(sources) if sources else "—", styles["td"]),
                    _p(f"{explanation}\nRefs: {'; '.join(refs) if refs else '—'}", styles["td"]),
                ]
            )
        story.append(_styled_table(ent_rows, [135, 135, 262]))

    # G. Repeated Activity (Duplicate Events)
    story.append(_p("G. Repeated Activity (Duplicate Events)", styles["h1"]))
    story.append(
        _p(
            "Preservation Policy: All original events and duplicate records remain preserved in the "
            "CaseChronicle database and original uploaded evidence files. No records were deleted.",
            styles["body"],
        )
    )
    if not dup_groups:
        story.append(_p("No deterministic duplicate event groups were flagged in this case.", styles["body"]))
    else:
        dup_rows: list[list[Any]] = [
            [
                _p("Group ID", styles["th"]),
                _p("Count & Matching Explanation", styles["th"]),
                _p("Preserved Event References", styles["th"]),
            ]
        ]
        for group_id, grp in sorted(dup_groups.items()):
            sample = grp[0]
            refs = [
                f"{evidence_map[e.evidence_file_id].original_filename if e.evidence_file_id in evidence_map else e.evidence_file_id} #{e.record_index}"
                for e in grp
            ]
            explanation = (
                f"Matched SHA-256 fingerprint over UTC timestamp ({_fmt_dt(sample.normalized_timestamp_utc)}), "
                f"event type ('{sample.event_type or 'unmapped'}'), and normalized identifiers."
            )
            dup_rows.append(
                [
                    _p(group_id, styles["mono"]),
                    _p(f"{len(grp)} events — {explanation}", styles["td"]),
                    _p("; ".join(refs), styles["td"]),
                ]
            )
        story.append(_styled_table(dup_rows, [90, 232, 210]))

    # H. Key Events, Insights, Findings & Review
    story.append(_p("H. Key Events, Insights, Findings and Investigator Review", styles["h1"]))
    if bookmarks:
        story.append(_p("Bookmarked Key Events:", styles["h2"]))
        bm_rows: list[list[Any]] = [
            [_p("UTC Timestamp", styles["th"]), _p("Activity & Source", styles["th"]), _p("Investigator Note", styles["th"])]
        ]
        for bm, ev in bookmarks:
            src_name = evidence_map[ev.evidence_file_id].original_filename if ev.evidence_file_id in evidence_map else str(ev.evidence_file_id)
            bm_rows.append(
                [
                    _p(_fmt_dt(ev.normalized_timestamp_utc), styles["mono"]),
                    _p(f"{ev.event_type or '—'} ({src_name} row #{ev.record_index})", styles["td"]),
                    _p(bm.note or "Starred key event.", styles["td"]),
                ]
            )
        story.append(_styled_table(bm_rows, [125, 195, 212]))
        story.append(Spacer(1, 6))
    story.append(
        _p(
            "Distinction: Automated findings below are deterministically generated by CaseChronicle rules "
            "and represent technical observations or leads. Investigator conclusions are reflected separately "
            "in the Review Status and Investigator Notes columns.",
            styles["body"],
        )
    )
    if not findings:
        story.append(_p("No findings have been generated for this case.", styles["body"]))
    else:
        fnd_rows: list[list[Any]] = [
            [
                _p("Type & Severity", styles["th"]),
                _p("Machine-Generated Finding & Explanation", styles["th"]),
                _p("References", styles["th"]),
                _p("Investigator Review", styles["th"]),
            ]
        ]
        for f in findings:
            refs: list[str] = []
            if f.evidence_file_id and f.evidence_file_id in evidence_map:
                refs.append(evidence_map[f.evidence_file_id].original_filename)
            if f.event_id:
                ev_match = next((e for e in all_events if e.id == f.event_id), None)
                if ev_match:
                    refs.append(f"Row #{ev_match.record_index}")
            if f.entity_id:
                ent_match = next((en for en in entities if en.id == f.entity_id), None)
                if ent_match:
                    refs.append(f"{ent_match.entity_type}:{ent_match.identifier_value}")

            fnd_rows.append(
                [
                    _p(f"{f.finding_type}\nSeverity: {f.severity.upper()}", styles["td"]),
                    _p(f"{f.title}\n{f.description}", styles["td"]),
                    _p(", ".join(refs) if refs else "Case-level", styles["td"]),
                    _p(
                        f"Status: {f.review_status}\nNotes: {f.reviewer_notes or 'No investigator notes recorded.'}",
                        styles["td"],
                    ),
                ]
            )
        story.append(_styled_table(fnd_rows, [95, 217, 90, 130]))

    # I. Records Needing Attention — Data Quality and Limitations (Integrity Verification)
    story.append(_p("I. Records Needing Attention — Data Quality and Limitations (Integrity Verification)", styles["h1"]))
    last_verify = next(
        (entry for entry in reversed(audit_logs) if entry.action == "evidence_integrity_verified"),
        None,
    )
    if last_verify and isinstance(last_verify.details_json, dict):
        vd = last_verify.details_json
        verify_summary = (
            f"Last integrity check ({_fmt_dt(last_verify.created_at)}): "
            f"{vd.get('ok_count', 0)} OK, {vd.get('mismatch_count', 0)} MISMATCH, {vd.get('missing_count', 0)} MISSING."
        )
        if vd.get("mismatched_files"):
            verify_summary += f" Mismatched files: {', '.join(vd['mismatched_files'])}."
    else:
        verify_summary = "No manual bulk file verification run yet (SHA-256 was captured at upload)."
    story.append(_p(verify_summary, styles["body"]))
    story.append(Spacer(1, 4))
    dq_rows = [
        [_p("Quarantine / Limitation Category", styles["th"]), _p("Count / Details", styles["th"])],
        [_p("Missing Timestamps", styles["td"]), _p(str(missing_ts), styles["td"])],
        [_p("Invalid / Unparseable Timestamps", styles["td"]), _p(str(invalid_ts), styles["td"])],
        [_p("Timezone Selection Required (Naive)", styles["td"]), _p(str(tz_req), styles["td"])],
        [_p("Ambiguous DST Fall-Back Hours", styles["td"]), _p(str(ambig_dst), styles["td"])],
        [_p("Nonexistent DST Spring-Forward Gaps", styles["td"]), _p(str(nonexist_dst), styles["td"])],
        [_p("Structural Parsing Anomalies", styles["td"]), _p(str(structural_err), styles["td"])],
        [
            _p("Parsing & Timezone Assumptions", styles["td"]),
            _p(
                "Supports UTF-8/UTF-8 BOM CSV (with headers) and JSON objects/arrays. Naive timestamps within a single "
                "evidence file share one investigator-selected IANA timezone; mixed-timezone naive rows require explicit offsets.",
                styles["td"],
            ),
        ],
        [
            _p("Prototype System Limitations", styles["td"]),
            _p(
                "Local SQLite development storage; no multi-user authentication, RBAC, or external RFC 3161 trusted timestamping.",
                styles["td"],
            ),
        ],
    ]
    story.append(_styled_table(dq_rows, [185, 347]))

    # J. Activity & Audit History (Full mode only for compact ~3-page short reports)
    if report_mode == "full":
        story.append(_p("J. Activity & Audit History", styles["h1"]))
        if not audit_logs:
            story.append(_p("No audit log entries recorded for this case.", styles["body"]))
        else:
            audit_rows: list[list[Any]] = [
                [
                    _p("Timestamp (UTC)", styles["th"]),
                    _p("Action", styles["th"]),
                    _p("Actor", styles["th"]),
                    _p("Sanitized Details", styles["th"]),
                ]
            ]
            for entry in audit_logs:
                audit_rows.append(
                    [
                        _p(_fmt_dt(entry.created_at), styles["mono"]),
                        _p(entry.action, styles["td"]),
                        _p(entry.actor, styles["td"]),
                        _p(_sanitize_audit_details(entry.details_json), styles["mono"]),
                    ]
                )
            story.append(_styled_table(audit_rows, [110, 105, 65, 252]))

        story.append(_p("Glossary Appendix (Plain-English Guide)", styles["h2"]))
        glossary_items = [
            "File Fingerprint (SHA-256): Unique 64-character check confirming whether stored bytes stayed identical.",
            "Normalized UTC Clock: Shared universal time used so events from different regions appear in exact chronological order.",
            "Shared Details (Correlation Lead): Exact matching account, IP, device, or transaction ID across events; never proof of identity.",
            "Records Needing Attention (Quarantined): Rows with missing, unreadable, or ambiguous dates preserved separately instead of being deleted.",
        ]
        for g in glossary_items:
            story.append(_p(f"- {g}", styles["body"]))

    # K. Limitations and Disclaimer
    story.append(_p("K. Limitations and Disclaimer", styles["h1"]))
    story.append(
        _callout_box(
            "CaseChronicle is an evidence-grounded investigation support prototype. "
            "This report is generated from records uploaded to the application and does not certify "
            "the authenticity, completeness, lawful acquisition, or chain of custody of the original evidence.",
            styles["notice"],
        )
    )

    def _draw_footer(canvas: Any, doc_obj: Any) -> None:
        canvas.saveState()
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(MUTED_TEXT)
        canvas.drawString(
            40,
            24,
            f"CaseChronicle Prototype Report · {case.case_number} · {report_id}",
        )
        canvas.drawRightString(letter[0] - 40, 24, f"Page {doc_obj.page}")
        canvas.restoreState()

    doc.build(story, onFirstPage=_draw_footer, onLaterPages=_draw_footer)
    pdf_bytes = buffer.getvalue()
    db.commit()

    safe_case_ref = "".join(
        ch if ch.isalnum() or ch in {"-", "_"} else "_" for ch in case.case_number
    )
    filename = f"CaseChronicle_{safe_case_ref}_{report_id}.pdf"

    return GeneratedPdfReport(
        report_id=report_id,
        filename=filename,
        generated_at_utc=generated_at,
        pdf_bytes=pdf_bytes,
    )

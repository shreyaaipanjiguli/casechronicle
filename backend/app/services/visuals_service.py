"""Deterministic visual overview services: Swimlane, Heatmap, Connection Graph, and Story View."""

import uuid
from collections import defaultdict
from datetime import datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import asc, select
from sqlalchemy.orm import Session

from app.models.entity import Entity, EventEntity
from app.models.event import Event
from app.models.evidence import EvidenceFile
from app.schemas.visuals import (
    CaseStoryResponse,
    ConnectionGraphResponse,
    GraphEdge,
    GraphNode,
    GroupByMode,
    HeatmapCell,
    QuietGapSpan,
    StorySessionItem,
    SwimlaneEventPoint,
    SwimlaneLane,
    TimelineOverviewResponse,
)
from app.services.case_service import get_case_or_404

OVERVIEW_EVENT_CAP = 5000
QUIET_GAP_MINUTES = 60
STORY_SESSION_GAP_MINUTES = 30


def _resolve_tz(tz_name: str | None) -> ZoneInfo | timezone:
    if not tz_name:
        return timezone.utc
    try:
        return ZoneInfo(tz_name)
    except (ZoneInfoNotFoundError, KeyError, ValueError):
        return timezone.utc


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def get_timeline_overview(
    db: Session,
    *,
    case_id: uuid.UUID,
    group_by: GroupByMode = "user",
) -> TimelineOverviewResponse:
    """Return capped (max 5,000 events) swimlanes, quiet gaps, and date x hour heatmap."""
    case = get_case_or_404(db, case_id)

    base_stmt = (
        select(Event, EvidenceFile.original_filename)
        .join(EvidenceFile, Event.evidence_file_id == EvidenceFile.id)
        .where(
            Event.case_id == case.id,
            Event.parse_status == "valid",
            Event.timestamp_status == "valid",
            Event.normalized_timestamp_utc.is_not(None),
        )
        .order_by(asc(Event.normalized_timestamp_utc), asc(Event.record_index))
    )

    all_rows = db.execute(base_stmt.limit(OVERVIEW_EVENT_CAP + 1)).all()
    is_truncated = len(all_rows) > OVERVIEW_EVENT_CAP
    rows = all_rows[:OVERVIEW_EVENT_CAP]

    # Count total exact events cleanly when truncated
    if is_truncated:
        from sqlalchemy import func

        total_events = (
            db.scalar(
                select(func.count(Event.id)).where(
                    Event.case_id == case.id,
                    Event.parse_status == "valid",
                    Event.timestamp_status == "valid",
                    Event.normalized_timestamp_utc.is_not(None),
                )
            )
            or len(rows)
        )
    else:
        total_events = len(rows)

    # Identify cross-source identifiers from Entity links
    cross_source_event_ids: set[uuid.UUID] = set()
    link_rows = db.execute(
        select(EventEntity.event_id, Event.evidence_file_id, EventEntity.entity_id)
        .join(Event, EventEntity.event_id == Event.id)
        .where(EventEntity.case_id == case.id)
    ).all()
    entity_files: dict[uuid.UUID, set[uuid.UUID]] = defaultdict(set)
    entity_events: dict[uuid.UUID, set[uuid.UUID]] = defaultdict(set)
    for ev_id, file_id, ent_id in link_rows:
        entity_files[ent_id].add(file_id)
        entity_events[ent_id].add(ev_id)
    for ent_id, files_set in entity_files.items():
        if len(files_set) >= 2:
            cross_source_event_ids.update(entity_events[ent_id])

    lanes_map: dict[str, list[SwimlaneEventPoint]] = defaultdict(list)
    heatmap_counts: dict[tuple[str, int], int] = defaultdict(int)
    timestamps: list[datetime] = []

    for ev, filename in rows:
        if ev.normalized_timestamp_utc is None:
            continue
        ts_utc = _ensure_utc(ev.normalized_timestamp_utc)
        timestamps.append(ts_utc)

        if group_by == "user":
            lane_key = (ev.actor_identifier or "").strip() or "Unassigned account"
        elif group_by == "ip":
            lane_key = (ev.source_ip or "").strip() or "No IP recorded"
        elif group_by == "device":
            lane_key = (ev.device_identifier or "").strip() or "No device recorded"
        else:
            lane_key = filename

        lanes_map[lane_key].append(
            SwimlaneEventPoint(
                id=ev.id,
                lane_key=lane_key,
                evidence_file_id=ev.evidence_file_id,
                source_filename=filename,
                record_index=ev.record_index,
                normalized_timestamp_utc=ts_utc,
                raw_timestamp=ev.raw_timestamp,
                event_type=ev.event_type,
                actor_identifier=ev.actor_identifier,
                source_ip=ev.source_ip,
                device_identifier=ev.device_identifier,
                transaction_id=ev.transaction_id,
                summary=ev.summary,
                duplicate_group_id=ev.duplicate_group_id,
                is_cross_source=ev.id in cross_source_event_ids,
            )
        )

        day_key = ts_utc.strftime("%Y-%m-%d")
        heatmap_counts[(day_key, ts_utc.hour)] += 1

    lanes = [
        SwimlaneLane(
            lane_key=key,
            lane_label=key,
            event_count=len(pts),
            events=pts,
        )
        for key, pts in sorted(lanes_map.items(), key=lambda kv: (-len(kv[1]), kv[0]))
    ]

    quiet_gaps: list[QuietGapSpan] = []
    for i in range(1, len(timestamps)):
        prev_ts = timestamps[i - 1]
        cur_ts = timestamps[i]
        diff_mins = int((cur_ts - prev_ts).total_seconds() // 60)
        if diff_mins >= QUIET_GAP_MINUTES:
            quiet_gaps.append(
                QuietGapSpan(
                    start_utc=prev_ts,
                    end_utc=cur_ts,
                    duration_minutes=diff_mins,
                )
            )

    heatmap = [
        HeatmapCell(date=day, hour=hr, count=cnt)
        for (day, hr), cnt in sorted(heatmap_counts.items())
    ]

    truncation_note = (
        f"Showing earliest {OVERVIEW_EVENT_CAP:,} of {total_events:,} events to keep charts responsive."
        if is_truncated
        else None
    )

    return TimelineOverviewResponse(
        case_id=case.id,
        case_timezone=case.default_timezone or "UTC",
        group_by=group_by,
        total_events=total_events,
        returned_events=len(rows),
        is_truncated=is_truncated,
        truncation_note=truncation_note,
        earliest_utc=timestamps[0] if timestamps else None,
        latest_utc=timestamps[-1] if timestamps else None,
        lanes=lanes,
        quiet_gaps=quiet_gaps,
        heatmap=heatmap,
    )


def get_connection_graph(
    db: Session,
    *,
    case_id: uuid.UUID,
    limit: int = 60,
) -> ConnectionGraphResponse:
    """Build deterministic exact-identifier graph with 3-column layout metadata."""
    case = get_case_or_404(db, case_id)

    entities = list(
        db.scalars(
            select(Entity)
            .where(Entity.case_id == case.id)
            .order_by(Entity.event_count.desc(), Entity.identifier_value.asc())
        ).all()
    )
    total_nodes = len(entities)
    selected_entities = entities[:limit]
    selected_ids = {e.id for e in selected_entities}

    # Fetch event links and source filenames for selected entities
    link_rows = db.execute(
        select(EventEntity.entity_id, EventEntity.event_id, EvidenceFile.original_filename)
        .join(Event, EventEntity.event_id == Event.id)
        .join(EvidenceFile, Event.evidence_file_id == EvidenceFile.id)
        .where(EventEntity.case_id == case.id)
    ).all()

    entity_filenames: dict[uuid.UUID, set[str]] = defaultdict(set)
    event_to_entities: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    event_to_filename: dict[uuid.UUID, str] = {}

    for ent_id, ev_id, fname in link_rows:
        entity_filenames[ent_id].add(fname)
        event_to_filename[ev_id] = fname
        if ent_id in selected_ids and ent_id not in event_to_entities[ev_id]:
            event_to_entities[ev_id].append(ent_id)

    nodes: list[GraphNode] = []
    for ent in selected_entities:
        files = sorted(entity_filenames.get(ent.id, set()))
        if ent.entity_type == "user":
            bucket = "left"
        elif ent.entity_type == "ip":
            bucket = "middle"
        else:
            bucket = "right"
        nodes.append(
            GraphNode(
                id=ent.id,
                entity_type=ent.entity_type,
                identifier_value=ent.identifier_value,
                label=ent.display_label or ent.identifier_value,
                event_count=ent.event_count,
                source_file_count=len(files),
                source_filenames=files,
                column_bucket=bucket,
            )
        )

    # Undirected edges weighted by co-occurring events
    edge_events: dict[tuple[uuid.UUID, uuid.UUID], list[uuid.UUID]] = defaultdict(list)
    edge_files: dict[tuple[uuid.UUID, uuid.UUID], set[str]] = defaultdict(set)

    for ev_id, ent_ids in event_to_entities.items():
        if len(ent_ids) < 2:
            continue
        sorted_ids = sorted(ent_ids, key=lambda x: str(x))
        fname = event_to_filename.get(ev_id, "")
        for i in range(len(sorted_ids)):
            for j in range(i + 1, len(sorted_ids)):
                pair = (sorted_ids[i], sorted_ids[j])
                edge_events[pair].append(ev_id)
                if fname:
                    edge_files[pair].add(fname)

    edges: list[GraphEdge] = []
    for (src, dst), ev_ids in sorted(
        edge_events.items(), key=lambda kv: -len(kv[1])
    ):
        edges.append(
            GraphEdge(
                source_id=src,
                target_id=dst,
                weight=len(ev_ids),
                cross_source=len(edge_files[(src, dst)]) >= 2,
                event_ids=ev_ids,
            )
        )

    return ConnectionGraphResponse(
        case_id=case.id,
        total_nodes=total_nodes,
        returned_nodes=len(nodes),
        has_more=total_nodes > len(nodes),
        nodes=nodes,
        edges=edges,
    )


def _format_local_hhmm(dt_utc: datetime, tz: ZoneInfo | timezone) -> str:
    local_dt = _ensure_utc(dt_utc).astimezone(tz)
    return local_dt.strftime("%H:%M %Z")


def get_case_story(
    db: Session,
    *,
    case_id: uuid.UUID,
) -> CaseStoryResponse:
    """Generate deterministic neutral chronological session paragraphs grouped by account."""
    case = get_case_or_404(db, case_id)
    tz = _resolve_tz(case.default_timezone)

    rows = db.execute(
        select(Event, EvidenceFile.original_filename)
        .join(EvidenceFile, Event.evidence_file_id == EvidenceFile.id)
        .where(
            Event.case_id == case.id,
            Event.parse_status == "valid",
            Event.timestamp_status == "valid",
            Event.normalized_timestamp_utc.is_not(None),
        )
        .order_by(asc(Event.normalized_timestamp_utc), asc(Event.record_index))
        .limit(OVERVIEW_EVENT_CAP)
    ).all()

    by_account: dict[str, list[tuple[Event, str]]] = defaultdict(list)
    for ev, fname in rows:
        acct = (ev.actor_identifier or "").strip() or "Unassigned account"
        by_account[acct].append((ev, fname))

    sessions: list[StorySessionItem] = []

    for acct, acct_rows in by_account.items():
        # Split into sessions on >30-minute gaps
        chunks: list[list[tuple[Event, str]]] = []
        current: list[tuple[Event, str]] = []
        for ev, fname in acct_rows:
            ts = _ensure_utc(ev.normalized_timestamp_utc)  # type: ignore[arg-type]
            if current:
                prev_ts = _ensure_utc(current[-1][0].normalized_timestamp_utc)  # type: ignore[arg-type]
                if (ts - prev_ts).total_seconds() / 60.0 > STORY_SESSION_GAP_MINUTES:
                    chunks.append(current)
                    current = []
            current.append((ev, fname))
        if current:
            chunks.append(current)

        for chunk in chunks:
            start_ts = _ensure_utc(chunk[0][0].normalized_timestamp_utc)  # type: ignore[arg-type]
            end_ts = _ensure_utc(chunk[-1][0].normalized_timestamp_utc)  # type: ignore[arg-type]
            ips = sorted({ev.source_ip.strip() for ev, _ in chunk if ev.source_ip and ev.source_ip.strip()})
            devices = sorted({ev.device_identifier.strip() for ev, _ in chunk if ev.device_identifier and ev.device_identifier.strip()})
            filenames = sorted({fname for _, fname in chunk})

            login_count = 0
            access_count = 0
            download_count = 0
            connect_count = 0
            txn_count = 0
            logout_count = 0
            other_count = 0

            for ev, _ in chunk:
                et = (ev.event_type or "").lower()
                if "logout" in et or "sign_out" in et:
                    logout_count += 1
                elif "login" in et or "sign_in" in et or "auth" in et:
                    login_count += 1
                elif "download" in et:
                    download_count += 1
                elif "file" in et or "access" in et or "read" in et:
                    access_count += 1
                elif "network" in et or "connect" in et or "http" in et or "dns" in et:
                    connect_count += 1
                elif "transaction" in et or "payment" in et or "transfer" in et or "wire" in et:
                    txn_count += 1
                else:
                    other_count += 1

            clauses: list[str] = []
            if login_count:
                clauses.append(
                    "logged in" if login_count == 1 else f"logged in {login_count} times"
                )
            if connect_count:
                clauses.append(
                    "connected to a destination"
                    if connect_count == 1
                    else f"connected {connect_count} times"
                )
            if access_count:
                clauses.append(
                    "accessed 1 file"
                    if access_count == 1
                    else f"accessed {access_count} files"
                )
            if download_count:
                clauses.append(
                    "downloaded 1 item"
                    if download_count == 1
                    else f"downloaded {download_count} items"
                )
            if txn_count:
                clauses.append(
                    "completed 1 transaction"
                    if txn_count == 1
                    else f"completed {txn_count} transactions"
                )
            if other_count:
                clauses.append(
                    f"recorded {other_count} other activit{'y' if other_count == 1 else 'ies'}"
                )
            if logout_count:
                clauses.append("logged out")

            if not clauses:
                clauses.append(f"recorded {len(chunk)} event(s)")

            if len(clauses) == 1:
                action_phrase = clauses[0]
            else:
                action_phrase = ", ".join(clauses[:-1]) + f" and {clauses[-1]}"

            where_parts: list[str] = []
            if ips:
                ip_label = ips[0] if len(ips) == 1 else f"{ips[0]} (+{len(ips) - 1} more IP)"
                where_parts.append(f"from {ip_label}")
            if devices:
                dev_label = (
                    devices[0]
                    if len(devices) == 1
                    else f"{devices[0]} (+{len(devices) - 1} more device)"
                )
                where_parts.append(f"using {dev_label}")
            where_text = f" {' '.join(where_parts)}" if where_parts else ""

            time_span = (
                f"At {_format_local_hhmm(start_ts, tz)}"
                if start_ts == end_ts
                else f"Between {_format_local_hhmm(start_ts, tz)} and {_format_local_hhmm(end_ts, tz)}"
            )
            sentence = f"{time_span}, {acct}{where_text} {action_phrase}."

            sessions.append(
                StorySessionItem(
                    account_label=acct,
                    start_utc=start_ts,
                    end_utc=end_ts,
                    sentence=sentence,
                    event_ids=[ev.id for ev, _ in chunk],
                    event_count=len(chunk),
                    source_filenames=filenames,
                )
            )

    sessions.sort(key=lambda s: s.start_utc)

    return CaseStoryResponse(
        case_id=case.id,
        case_timezone=case.default_timezone or "UTC",
        total_events_summarized=len(rows),
        sessions=sessions,
    )

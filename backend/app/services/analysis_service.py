"""Deterministic duplicate detection, exact identifier correlation, and findings service."""

import hashlib
import uuid
from collections import defaultdict
from datetime import datetime
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models.entity import Entity, EventEntity
from app.models.event import Event
from app.models.evidence import EvidenceFile
from app.models.finding import Finding
from app.schemas.analysis import (
    CaseAnalysisResponse,
    EntityDetailEventItem,
    EntityDetailResponse,
    EntitySummaryResponse,
    FindingResponse,
    FindingReviewRequest,
)
from app.services.audit_service import record_audit_log
from app.services.case_service import get_case_or_404
from app.services.rules_service import apply_pattern_rules_to_findings


def _norm_ident(value: str | None, *, case_insensitive: bool = True) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    return cleaned.lower() if case_insensitive else cleaned


def _extract_event_identifiers(ev: Event) -> list[tuple[str, str, str, str]]:
    """
    Extract exact normalized identifiers from an Event.

    Returns list of (entity_type, normalized_value, display_label, role).
    """
    candidates: list[tuple[str, str | None, str, bool]] = [
        ("user", ev.actor_identifier, "actor", True),
        ("target", ev.target_identifier, "target", True),
        ("ip", ev.source_ip, "source_ip", True),
        ("device", ev.device_identifier, "device", False),
        ("transaction", ev.transaction_id, "transaction", False),
    ]
    extracted: list[tuple[str, str, str, str]] = []
    for entity_type, raw_val, role, ci in candidates:
        norm = _norm_ident(raw_val, case_insensitive=ci)
        if norm and raw_val:
            extracted.append((entity_type, norm, raw_val.strip(), role))
    return extracted


def _compute_duplicate_signature(ev: Event) -> str | None:
    """Compute a deterministic duplicate signature for valid normalized events.

    Excludes external_event_id so identical records exported from different systems
    or rows with sequential export IDs are flagged for investigator review without deletion.
    """
    if ev.normalized_timestamp_utc is None or ev.parse_status != "valid":
        return None

    parts = [
        ev.normalized_timestamp_utc.isoformat(),
        (ev.event_type or "").strip().lower(),
        _norm_ident(ev.actor_identifier, case_insensitive=True) or "",
        _norm_ident(ev.target_identifier, case_insensitive=True) or "",
        _norm_ident(ev.source_ip, case_insensitive=True) or "",
        _norm_ident(ev.device_identifier, case_insensitive=False) or "",
        _norm_ident(ev.transaction_id, case_insensitive=False) or "",
    ]
    # Require at least one semantic field beyond timestamp so empty-column timestamps aren't falsely merged
    if not any(parts[1:]):
        return None
    joined = "|".join(parts)
    digest = hashlib.sha256(joined.encode("utf-8")).hexdigest()[:10].upper()
    return f"DUP-{digest}"


def _upsert_finding(
    db: Session,
    *,
    existing_by_fp: dict[str, Finding],
    case_id: uuid.UUID,
    fingerprint: str,
    finding_type: str,
    severity: str,
    title: str,
    description: str,
    evidence_file_id: uuid.UUID | None = None,
    event_id: uuid.UUID | None = None,
    entity_id: uuid.UUID | None = None,
    details_json: dict[str, Any] | None = None,
) -> Finding:
    """Insert or update a deterministic Finding while preserving investigator review state."""
    existing = existing_by_fp.get(fingerprint)
    if existing is not None:
        existing.finding_type = finding_type
        existing.severity = severity
        existing.title = title
        existing.description = description
        existing.evidence_file_id = evidence_file_id
        existing.event_id = event_id
        existing.entity_id = entity_id
        existing.details_json = details_json
        return existing

    finding = Finding(
        case_id=case_id,
        fingerprint=fingerprint,
        finding_type=finding_type,
        severity=severity,
        title=title,
        description=description,
        evidence_file_id=evidence_file_id,
        event_id=event_id,
        entity_id=entity_id,
        details_json=details_json,
        review_status="open",
    )
    db.add(finding)
    return finding


def run_case_analysis(db: Session, case_id: uuid.UUID) -> CaseAnalysisResponse:
    """
    Run deterministic duplicate detection, exact identifier correlation, pattern rules, and data-quality findings.

    - Never deletes duplicate events.
    - Never claims shared identifiers prove identity.
    - Preserves investigator review statuses on unchanged fingerprints across re-runs.
    """
    case = get_case_or_404(db, case_id)

    events = list(
        db.scalars(
            select(Event)
            .where(Event.case_id == case_id)
            .order_by(Event.evidence_file_id.asc(), Event.record_index.asc())
        ).all()
    )
    evidence_map = {
        ev_file.id: ev_file
        for ev_file in db.scalars(
            select(EvidenceFile).where(EvidenceFile.case_id == case_id)
        ).all()
    }

    # 1. Deterministic duplicate detection (never deletes records)
    sig_groups: dict[str, list[Event]] = defaultdict(list)
    for ev in events:
        sig = _compute_duplicate_signature(ev)
        if sig is not None:
            sig_groups[sig].append(ev)

    duplicate_groups: dict[str, list[Event]] = {
        group_id: grp for group_id, grp in sig_groups.items() if len(grp) >= 2
    }

    event_to_dup_group: dict[uuid.UUID, str] = {}
    for group_id, grp in duplicate_groups.items():
        for ev in grp:
            event_to_dup_group[ev.id] = group_id

    for ev in events:
        ev.duplicate_group_id = event_to_dup_group.get(ev.id)

    # 2. Exact identifier correlation (Entity + EventEntity)
    # Detach existing findings from entities before rebuilding entities so identity map stays clean
    existing_findings = list(
        db.scalars(select(Finding).where(Finding.case_id == case_id)).all()
    )
    for existing_f in existing_findings:
        existing_f.entity_id = None
    db.flush()

    db.execute(delete(EventEntity).where(EventEntity.case_id == case_id))
    db.execute(delete(Entity).where(Entity.case_id == case_id))
    db.flush()

    entity_buckets: dict[tuple[str, str], list[tuple[Event, str, str]]] = defaultdict(list)
    for ev in events:
        for ent_type, norm_val, display_label, role in _extract_event_identifiers(ev):
            entity_buckets[(ent_type, norm_val)].append((ev, display_label, role))

    created_entities: dict[tuple[str, str], Entity] = {}
    cross_source_entities_count = 0

    for (ent_type, norm_val), occurrences in sorted(entity_buckets.items()):
        timestamps = [
            ev.normalized_timestamp_utc
            for ev, _, _ in occurrences
            if ev.normalized_timestamp_utc is not None
        ]
        distinct_event_ids = {ev.id for ev, _, _ in occurrences}
        distinct_files = {ev.evidence_file_id for ev, _, _ in occurrences}
        if len(distinct_files) >= 2:
            cross_source_entities_count += 1

        entity = Entity(
            case_id=case_id,
            entity_type=ent_type,
            identifier_value=norm_val,
            display_label=occurrences[0][1],
            event_count=len(distinct_event_ids),
            first_seen_utc=min(timestamps) if timestamps else None,
            last_seen_utc=max(timestamps) if timestamps else None,
        )
        db.add(entity)
        db.flush()
        created_entities[(ent_type, norm_val)] = entity

        seen_links: set[tuple[uuid.UUID, str]] = set()
        for ev, _, role in occurrences:
            if (ev.id, role) in seen_links:
                continue
            seen_links.add((ev.id, role))
            db.add(
                EventEntity(
                    case_id=case_id,
                    entity_id=entity.id,
                    event_id=ev.id,
                    role=role,
                )
            )

    # 3. Deterministic Findings Generation (upsert by fingerprint, preserve review state)
    existing_by_fp: dict[str, Finding] = {
        f.fingerprint: f for f in existing_findings if f.fingerprint
    }
    active_fingerprints: set[str] = set()

    # 3a. Duplicate event findings
    for group_id, grp in sorted(duplicate_groups.items()):
        fp = f"dup:{group_id}"
        active_fingerprints.add(fp)
        source_refs = [
            {
                "event_id": str(e.id),
                "filename": evidence_map[e.evidence_file_id].original_filename
                if e.evidence_file_id in evidence_map
                else str(e.evidence_file_id),
                "record_index": e.record_index,
            }
            for e in grp
        ]
        sample = grp[0]
        _upsert_finding(
            db,
            existing_by_fp=existing_by_fp,
            case_id=case_id,
            fingerprint=fp,
            finding_type="duplicate_event",
            severity="medium",
            title=f"Deterministic duplicate group {group_id} ({len(grp)} events)",
            description=(
                f"{len(grp)} imported events share identical normalized UTC timestamp "
                f"({sample.normalized_timestamp_utc.isoformat() if sample.normalized_timestamp_utc else 'N/A'}), "
                f"event type ('{sample.event_type or 'unmapped'}'), and identifier signature. "
                "Duplicates are flagged for analyst review and never deleted automatically."
            ),
            evidence_file_id=sample.evidence_file_id,
            event_id=sample.id,
            details_json={"duplicate_group_id": group_id, "occurrences": source_refs},
        )

    # 3b. Shared identifier correlation clusters (2+ events or 2+ source files)
    for (ent_type, norm_val), entity in created_entities.items():
        occurrences = entity_buckets[(ent_type, norm_val)]
        distinct_files = sorted(
            {
                evidence_map[ev.evidence_file_id].original_filename
                for ev, _, _ in occurrences
                if ev.evidence_file_id in evidence_map
            }
        )
        if entity.event_count < 2 and len(distinct_files) < 2:
            continue

        fp = f"corr:{ent_type}:{norm_val}"
        active_fingerprints.add(fp)
        is_cross_source = len(distinct_files) >= 2
        _upsert_finding(
            db,
            existing_by_fp=existing_by_fp,
            case_id=case_id,
            fingerprint=fp,
            finding_type="shared_identifier_cluster",
            severity="medium" if is_cross_source else "info",
            title=(
                f"Cross-source shared {ent_type} identifier: {entity.display_label or norm_val}"
                if is_cross_source
                else f"Repeated {ent_type} identifier: {entity.display_label or norm_val}"
            ),
            description=(
                f"Exact {ent_type} identifier '{entity.display_label or norm_val}' appears in "
                f"{entity.event_count} event(s) across {len(distinct_files)} source file(s) "
                f"({', '.join(distinct_files)}). Shared identifiers indicate correlation leads only "
                "and do not prove real-world identity or attribution."
            ),
            entity_id=entity.id,
            details_json={
                "entity_type": ent_type,
                "identifier_value": norm_val,
                "event_count": entity.event_count,
                "source_files": distinct_files,
                "cross_source": is_cross_source,
            },
        )

    # 3c. Data-quality findings per evidence file
    events_by_file: dict[uuid.UUID, list[Event]] = defaultdict(list)
    for ev in events:
        events_by_file[ev.evidence_file_id].append(ev)

    for ev_file_id, file_events in events_by_file.items():
        ev_file = evidence_map.get(ev_file_id)
        filename = ev_file.original_filename if ev_file else str(ev_file_id)

        quarantined = [
            e for e in file_events if e.timestamp_status != "valid" or e.parse_status != "valid"
        ]
        if quarantined:
            dst_issues = [
                e for e in quarantined if e.timestamp_status in {"ambiguous_dst", "nonexistent_dst"}
            ]
            missing_ts = [e for e in quarantined if e.timestamp_status == "missing"]
            other_ts = [
                e
                for e in quarantined
                if e.timestamp_status not in {"ambiguous_dst", "nonexistent_dst", "missing"}
            ]

            if dst_issues:
                fp = f"dq:dst:{ev_file_id}"
                active_fingerprints.add(fp)
                _upsert_finding(
                    db,
                    existing_by_fp=existing_by_fp,
                    case_id=case_id,
                    fingerprint=fp,
                    finding_type="timezone_assumption",
                    severity="high",
                    title=f"DST timestamp anomaly in {filename} ({len(dst_issues)} record(s))",
                    description=(
                        f"{len(dst_issues)} record(s) in '{filename}' fell on an ambiguous DST fall-back "
                        "or nonexistent DST spring-forward hour and were quarantined rather than guessed."
                    ),
                    evidence_file_id=ev_file_id,
                    event_id=dst_issues[0].id,
                    details_json={
                        "record_indices": [e.record_index for e in dst_issues[:25]],
                        "statuses": sorted({e.timestamp_status for e in dst_issues}),
                    },
                )

            if missing_ts:
                fp = f"dq:missing_ts:{ev_file_id}"
                active_fingerprints.add(fp)
                _upsert_finding(
                    db,
                    existing_by_fp=existing_by_fp,
                    case_id=case_id,
                    fingerprint=fp,
                    finding_type="missing_field",
                    severity="medium",
                    title=f"Missing timestamps in {filename} ({len(missing_ts)} record(s))",
                    description=(
                        f"{len(missing_ts)} record(s) in '{filename}' lacked a timestamp value "
                        "and were quarantined in Invalid Records so they are never silently dropped."
                    ),
                    evidence_file_id=ev_file_id,
                    event_id=missing_ts[0].id,
                    details_json={"record_indices": [e.record_index for e in missing_ts[:25]]},
                )

            if other_ts:
                fp = f"dq:invalid:{ev_file_id}"
                active_fingerprints.add(fp)
                _upsert_finding(
                    db,
                    existing_by_fp=existing_by_fp,
                    case_id=case_id,
                    fingerprint=fp,
                    finding_type="invalid_timestamp",
                    severity="high",
                    title=f"Invalid or unparseable records in {filename} ({len(other_ts)} record(s))",
                    description=(
                        f"{len(other_ts)} record(s) in '{filename}' failed timestamp or structural parsing "
                        "and remain quarantined for forensic inspection."
                    ),
                    evidence_file_id=ev_file_id,
                    event_id=other_ts[0].id,
                    details_json={"record_indices": [e.record_index for e in other_ts[:25]]},
                )

        # Check if file lacks any identifying attributes across all its events
        if file_events and not any(
            e.actor_identifier or e.source_ip or e.device_identifier or e.transaction_id
            for e in file_events
        ):
            fp = f"dq:no_identifiers:{ev_file_id}"
            active_fingerprints.add(fp)
            _upsert_finding(
                db,
                existing_by_fp=existing_by_fp,
                case_id=case_id,
                fingerprint=fp,
                finding_type="missing_field",
                severity="low",
                title=f"No entity identifiers mapped in {filename}",
                description=(
                    f"Events imported from '{filename}' contain no mapped user, IP, device, "
                    "or transaction identifiers for cross-source correlation."
                ),
                evidence_file_id=ev_file_id,
                details_json={"event_count": len(file_events)},
            )

    # 3d. Deterministic R1-R8 pattern detection rules
    valid_events_only = [
        ev
        for ev in events
        if ev.parse_status == "valid"
        and ev.timestamp_status == "valid"
        and ev.normalized_timestamp_utc is not None
    ]
    _, used_rule_thresholds = apply_pattern_rules_to_findings(
        db,
        case=case,
        valid_events=valid_events_only,
        existing_by_fp=existing_by_fp,
        active_fingerprints=active_fingerprints,
        upsert_fn=_upsert_finding,
    )

    # Remove obsolete open auto-findings that no longer apply after re-import
    for fp, existing in existing_by_fp.items():
        if fp not in active_fingerprints and existing.review_status == "open":
            db.delete(existing)

    db.flush()

    final_findings = list(
        db.scalars(select(Finding).where(Finding.case_id == case_id)).all()
    )
    by_type: dict[str, int] = defaultdict(int)
    for item in final_findings:
        by_type[item.finding_type] += 1

    record_audit_log(
        db,
        action="case_analyzed",
        case_id=case_id,
        entity_type="investigation_case",
        entity_id=str(case_id),
        details={
            "analyzed_events_count": len(events),
            "duplicate_groups_count": len(duplicate_groups),
            "flagged_duplicate_events_count": len(event_to_dup_group),
            "entities_count": len(created_entities),
            "cross_source_entities_count": cross_source_entities_count,
            "findings_total": len(final_findings),
            "rule_thresholds_used": used_rule_thresholds.model_dump(),
        },
    )
    db.commit()

    return CaseAnalysisResponse(
        case_id=case_id,
        analyzed_events_count=len(events),
        duplicate_groups_count=len(duplicate_groups),
        flagged_duplicate_events_count=len(event_to_dup_group),
        entities_count=len(created_entities),
        cross_source_entities_count=cross_source_entities_count,
        findings_total=len(final_findings),
        findings_by_type=dict(by_type),
        message=(
            f"Analyzed {len(events)} event(s): {len(created_entities)} identifier entities, "
            f"{len(duplicate_groups)} duplicate group(s), and {len(final_findings)} finding(s)."
        ),
    )


def list_case_entities(
    db: Session,
    *,
    case_id: uuid.UUID,
    entity_type: str | None = None,
    min_events: int = 1,
    cross_source_only: bool = False,
    search: str | None = None,
) -> list[EntitySummaryResponse]:
    """List exact correlated identifiers for a case."""
    get_case_or_404(db, case_id)

    stmt = (
        select(Entity)
        .where(Entity.case_id == case_id, Entity.event_count >= min_events)
        .order_by(Entity.event_count.desc(), Entity.entity_type.asc(), Entity.identifier_value.asc())
    )
    if entity_type and entity_type != "all":
        stmt = stmt.where(Entity.entity_type == entity_type)
    if search and search.strip():
        stmt = stmt.where(Entity.identifier_value.ilike(f"%{search.strip()}%"))

    entities = list(db.scalars(stmt).all())
    if not entities:
        return []

    entity_ids = [e.id for e in entities]
    file_rows = db.execute(
        select(EventEntity.entity_id, EvidenceFile.original_filename)
        .join(Event, EventEntity.event_id == Event.id)
        .join(EvidenceFile, Event.evidence_file_id == EvidenceFile.id)
        .where(EventEntity.entity_id.in_(entity_ids))
        .distinct()
    ).all()

    files_by_entity: dict[uuid.UUID, list[str]] = defaultdict(list)
    for eid, fname in file_rows:
        files_by_entity[eid].append(fname)

    results: list[EntitySummaryResponse] = []
    for ent in entities:
        fnames = sorted(set(files_by_entity.get(ent.id, [])))
        if cross_source_only and len(fnames) < 2:
            continue
        results.append(
            EntitySummaryResponse(
                id=ent.id,
                case_id=ent.case_id,
                entity_type=ent.entity_type,
                identifier_value=ent.identifier_value,
                display_label=ent.display_label,
                event_count=ent.event_count,
                source_file_count=len(fnames),
                source_filenames=fnames,
                first_seen_utc=ent.first_seen_utc,
                last_seen_utc=ent.last_seen_utc,
            )
        )
    return results


def get_entity_detail(
    db: Session,
    *,
    entity_id: uuid.UUID,
    case_id: uuid.UUID | None = None,
) -> EntityDetailResponse:
    """Return an entity and all timeline events linked to it."""
    entity = db.get(Entity, entity_id)
    if entity is None or (case_id is not None and entity.case_id != case_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Entity '{entity_id}' was not found.",
        )

    rows = db.execute(
        select(Event, EvidenceFile.original_filename, EventEntity.role)
        .join(EventEntity, EventEntity.event_id == Event.id)
        .join(EvidenceFile, Event.evidence_file_id == EvidenceFile.id)
        .where(EventEntity.entity_id == entity.id)
        .order_by(Event.normalized_timestamp_utc.asc(), Event.record_index.asc())
    ).all()

    fnames = sorted({fname for _, fname, _ in rows})

    return EntityDetailResponse(
        entity=EntitySummaryResponse(
            id=entity.id,
            case_id=entity.case_id,
            entity_type=entity.entity_type,
            identifier_value=entity.identifier_value,
            display_label=entity.display_label,
            event_count=entity.event_count,
            source_file_count=len(fnames),
            source_filenames=fnames,
            first_seen_utc=entity.first_seen_utc,
            last_seen_utc=entity.last_seen_utc,
        ),
        events=[
            EntityDetailEventItem(
                event_id=ev.id,
                evidence_file_id=ev.evidence_file_id,
                source_filename=fname,
                record_index=ev.record_index,
                role=role,
                raw_timestamp=ev.raw_timestamp,
                normalized_timestamp_utc=ev.normalized_timestamp_utc,
                event_type=ev.event_type,
                summary=ev.summary,
                duplicate_group_id=ev.duplicate_group_id,
            )
            for ev, fname, role in rows
        ],
    )


def list_case_findings(
    db: Session,
    *,
    case_id: uuid.UUID,
    finding_type: str | None = None,
    severity: str | None = None,
    review_status: str | None = None,
) -> list[FindingResponse]:
    """List findings for a case with optional filters."""
    get_case_or_404(db, case_id)

    stmt = (
        select(Finding)
        .where(Finding.case_id == case_id)
        .order_by(Finding.created_at.desc(), Finding.title.asc())
    )
    if finding_type and finding_type != "all":
        stmt = stmt.where(Finding.finding_type == finding_type)
    if severity and severity != "all":
        stmt = stmt.where(Finding.severity == severity)
    if review_status and review_status != "all":
        stmt = stmt.where(Finding.review_status == review_status)

    findings = list(db.scalars(stmt).all())
    return [FindingResponse.model_validate(item) for item in findings]


def review_finding(
    db: Session,
    *,
    finding_id: uuid.UUID,
    payload: FindingReviewRequest,
    case_id: uuid.UUID | None = None,
) -> FindingResponse:
    """Update investigator review status and notes for a finding and write AuditLog."""
    finding = db.get(Finding, finding_id)
    if finding is None or (case_id is not None and finding.case_id != case_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Finding '{finding_id}' was not found.",
        )

    previous_status = finding.review_status
    finding.review_status = payload.review_status
    finding.reviewer_notes = (
        payload.reviewer_notes.strip()
        if payload.reviewer_notes is not None and payload.reviewer_notes.strip()
        else None
    )

    record_audit_log(
        db,
        action="finding_reviewed",
        case_id=finding.case_id,
        entity_type="finding",
        entity_id=str(finding.id),
        details={
            "previous_status": previous_status,
            "new_status": finding.review_status,
            "finding_type": finding.finding_type,
            "has_notes": bool(finding.reviewer_notes),
        },
    )
    db.commit()
    db.refresh(finding)
    return FindingResponse.model_validate(finding)

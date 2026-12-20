"""Deterministic R1-R8 pattern detection registry and configurable rule settings service."""

import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy.orm import Session

from app.models.case import InvestigationCase
from app.models.event import Event
from app.models.finding import Finding
from app.schemas.analysis import RuleDescriptor, RuleSettingsResponse, RuleThresholds
from app.services.audit_service import record_audit_log
from app.services.case_service import get_case_or_404


RULE_REGISTRY: tuple[RuleDescriptor, ...] = (
    RuleDescriptor(
        rule_id="R1",
        name="Many addresses",
        summary="Detects one account appearing with multiple distinct IP addresses within a short time window.",
    ),
    RuleDescriptor(
        rule_id="R2",
        name="Shared device",
        summary="Detects multiple distinct accounts appearing on one device identifier within a short time window.",
    ),
    RuleDescriptor(
        rule_id="R3",
        name="Transaction without login",
        summary="Detects a transaction record without an earlier login for that account in the lookback window.",
    ),
    RuleDescriptor(
        rule_id="R4",
        name="Activity after logout",
        summary="Detects recorded events for an account after a logout without an intervening login.",
    ),
    RuleDescriptor(
        rule_id="R5",
        name="Activity burst",
        summary="Detects a rapid cluster of events for one account within a short time window.",
    ),
    RuleDescriptor(
        rule_id="R6",
        name="Quiet gap",
        summary="Detects a long pause between consecutive chronological events for an account.",
    ),
    RuleDescriptor(
        rule_id="R7",
        name="Outside working hours",
        summary="Detects events occurring outside the configured local working hours for the investigation.",
    ),
    RuleDescriptor(
        rule_id="R8",
        name="Access then download",
        summary="Detects file access followed shortly by a download matching on account or device/IP.",
    ),
)

_LOGIN_TOKENS = ("login", "sign_in", "signin", "auth_success")
_LOGOUT_TOKENS = ("logout", "sign_out", "signout")
_TXN_TOKENS = ("transaction", "payment", "wire", "transfer", "txn")
_ACCESS_TOKENS = ("file_access", "file_open", "document_open", "read")
_DOWNLOAD_TOKENS = ("download", "export", "archive")


@dataclass(slots=True)
class RuleFindingCandidate:
    fingerprint: str
    rule_id: str
    rule_name: str
    severity: str
    title: str
    explanation_body: str
    event_ids: list[uuid.UUID]
    details: dict[str, Any]


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _resolve_tz(tz_name: str | None) -> ZoneInfo | timezone:
    if not tz_name:
        return timezone.utc
    try:
        return ZoneInfo(tz_name)
    except (ZoneInfoNotFoundError, KeyError, ValueError):
        return timezone.utc


def _is_login(ev: Event) -> bool:
    et = (ev.event_type or "").lower()
    return any(tok in et for tok in _LOGIN_TOKENS) and not _is_logout(ev)


def _is_logout(ev: Event) -> bool:
    et = (ev.event_type or "").lower()
    return any(tok in et for tok in _LOGOUT_TOKENS)


def _is_transaction(ev: Event) -> bool:
    et = (ev.event_type or "").lower()
    return bool((ev.transaction_id and ev.transaction_id.strip()) and any(t in et for t in _TXN_TOKENS)) or any(
        t in et for t in _TXN_TOKENS
    )


def _is_file_access(ev: Event) -> bool:
    et = (ev.event_type or "").lower()
    return any(tok in et for tok in _ACCESS_TOKENS)


def _is_download(ev: Event) -> bool:
    et = (ev.event_type or "").lower()
    return any(tok in et for tok in _DOWNLOAD_TOKENS)


def get_effective_thresholds(case: InvestigationCase) -> RuleThresholds:
    """Merge persisted case rule settings safely with deterministic defaults."""
    raw = case.analysis_settings_json
    if not isinstance(raw, dict):
        return RuleThresholds()
    return RuleThresholds.model_validate(raw)


def get_rule_settings(db: Session, case_id: uuid.UUID) -> RuleSettingsResponse:
    """Return active rule thresholds, defaults, and human-readable rule metadata."""
    case = get_case_or_404(db, case_id)
    return RuleSettingsResponse(
        case_id=case.id,
        case_timezone=case.default_timezone or "UTC",
        thresholds=get_effective_thresholds(case),
        defaults=RuleThresholds(),
        rules=list(RULE_REGISTRY),
    )


def update_rule_settings(
    db: Session,
    *,
    case_id: uuid.UUID,
    thresholds: RuleThresholds,
    reset_to_defaults: bool = False,
) -> RuleSettingsResponse:
    """Update or reset configurable rule thresholds and log to AuditLog."""
    case = get_case_or_404(db, case_id)
    final_thresholds = RuleThresholds() if reset_to_defaults else thresholds
    case.analysis_settings_json = final_thresholds.model_dump()
    record_audit_log(
        db,
        action="rule_settings_updated",
        case_id=case.id,
        entity_type="investigation_case",
        entity_id=str(case.id),
        details={
            "reset_to_defaults": reset_to_defaults,
            "thresholds": case.analysis_settings_json,
        },
    )
    db.commit()
    db.refresh(case)
    return get_rule_settings(db, case.id)


def _format_rule_description(body: str) -> str:
    cleaned = body.strip()
    if not cleaned.startswith("Pattern to review:"):
        cleaned = f"Pattern to review: {cleaned}"
    suffix = "This is a pattern to review, not evidence of wrongdoing."
    if not cleaned.endswith(suffix):
        cleaned = f"{cleaned.rstrip('.')} . {suffix}".replace(" . ", ". ")
    return cleaned


def evaluate_pattern_rules(
    *,
    case: InvestigationCase,
    valid_events: list[Event],
) -> tuple[list[RuleFindingCandidate], RuleThresholds]:
    """Run deterministic R1-R8 rules over chronologically ordered valid events."""
    cfg = get_effective_thresholds(case)
    ordered = sorted(
        [e for e in valid_events if e.normalized_timestamp_utc is not None],
        key=lambda e: (_ensure_utc(e.normalized_timestamp_utc), e.record_index),  # type: ignore[arg-type]
    )
    if not ordered:
        return [], cfg

    candidates: list[RuleFindingCandidate] = []

    by_actor: dict[str, list[Event]] = defaultdict(list)
    by_device: dict[str, list[Event]] = defaultdict(list)
    for ev in ordered:
        if ev.actor_identifier and ev.actor_identifier.strip():
            by_actor[ev.actor_identifier.strip()].append(ev)
        if ev.device_identifier and ev.device_identifier.strip():
            by_device[ev.device_identifier.strip()].append(ev)

    # R1 — Many addresses: one account >= N distinct IPs within window
    win_r1 = timedelta(minutes=cfg.many_addresses_window_minutes)
    for actor, evs in by_actor.items():
        ip_evs = [e for e in evs if e.source_ip and e.source_ip.strip()]
        best_slice: list[Event] = []
        best_ips: set[str] = set()
        left = 0
        for right in range(len(ip_evs)):
            t_right = _ensure_utc(ip_evs[right].normalized_timestamp_utc)  # type: ignore[arg-type]
            while (
                left <= right
                and t_right - _ensure_utc(ip_evs[left].normalized_timestamp_utc) > win_r1  # type: ignore[arg-type]
            ):
                left += 1
            window_slice = ip_evs[left : right + 1]
            distinct = {e.source_ip.strip() for e in window_slice if e.source_ip}
            if len(distinct) >= cfg.many_addresses_min_ips and len(distinct) > len(best_ips):
                best_ips = distinct
                best_slice = window_slice
        if best_slice:
            candidates.append(
                RuleFindingCandidate(
                    fingerprint=f"rule:R1:{actor.lower()}",
                    rule_id="R1",
                    rule_name="Many addresses",
                    severity="medium",
                    title=f"Pattern to review: Many addresses for account '{actor}' (R1)",
                    explanation_body=(
                        f"Account '{actor}' appeared across {len(best_ips)} distinct IP addresses "
                        f"({', '.join(sorted(best_ips))}) within {cfg.many_addresses_window_minutes} minutes "
                        f"(threshold: {cfg.many_addresses_min_ips} IPs in {cfg.many_addresses_window_minutes}m) "
                        f"across {len(best_slice)} event(s)."
                    ),
                    event_ids=[e.id for e in best_slice],
                    details={"distinct_ips": sorted(best_ips), "account": actor},
                )
            )

    # R2 — Shared device: >= N accounts using one device within window
    win_r2 = timedelta(minutes=cfg.shared_device_window_minutes)
    for device, evs in by_device.items():
        acct_evs = [e for e in evs if e.actor_identifier and e.actor_identifier.strip()]
        best_slice = []
        best_accts: set[str] = set()
        left = 0
        for right in range(len(acct_evs)):
            t_right = _ensure_utc(acct_evs[right].normalized_timestamp_utc)  # type: ignore[arg-type]
            while (
                left <= right
                and t_right - _ensure_utc(acct_evs[left].normalized_timestamp_utc) > win_r2  # type: ignore[arg-type]
            ):
                left += 1
            window_slice = acct_evs[left : right + 1]
            distinct = {e.actor_identifier.strip() for e in window_slice if e.actor_identifier}
            if len(distinct) >= cfg.shared_device_min_accounts and len(distinct) > len(best_accts):
                best_accts = distinct
                best_slice = window_slice
        if best_slice:
            candidates.append(
                RuleFindingCandidate(
                    fingerprint=f"rule:R2:{device}",
                    rule_id="R2",
                    rule_name="Shared device",
                    severity="medium",
                    title=f"Pattern to review: Shared device '{device}' across {len(best_accts)} accounts (R2)",
                    explanation_body=(
                        f"Device '{device}' was recorded for {len(best_accts)} distinct accounts "
                        f"({', '.join(sorted(best_accts))}) within {cfg.shared_device_window_minutes} minutes "
                        f"(threshold: {cfg.shared_device_min_accounts} accounts in {cfg.shared_device_window_minutes}m) "
                        f"over {len(best_slice)} event(s)."
                    ),
                    event_ids=[e.id for e in best_slice],
                    details={"accounts": sorted(best_accts), "device": device},
                )
            )

    # R3 — Transaction without login in preceding N hours
    lookback = timedelta(hours=cfg.txn_without_login_lookback_hours)
    for actor, evs in by_actor.items():
        flagged_txns: list[Event] = []
        login_times: list[datetime] = []
        for ev in evs:
            ts = _ensure_utc(ev.normalized_timestamp_utc)  # type: ignore[arg-type]
            if _is_login(ev):
                login_times.append(ts)
            elif _is_transaction(ev):
                has_prior_login = any(ts - lookback <= lt <= ts for lt in login_times)
                if not has_prior_login:
                    flagged_txns.append(ev)
        if flagged_txns:
            candidates.append(
                RuleFindingCandidate(
                    fingerprint=f"rule:R3:{actor.lower()}",
                    rule_id="R3",
                    rule_name="Transaction without login",
                    severity="medium",
                    title=f"Pattern to review: Transaction without prior login for '{actor}' (R3)",
                    explanation_body=(
                        f"Detected {len(flagged_txns)} transaction event(s) for account '{actor}' "
                        f"with no matching login event in the preceding {cfg.txn_without_login_lookback_hours:g} hour(s)."
                    ),
                    event_ids=[e.id for e in flagged_txns],
                    details={"account": actor, "count": len(flagged_txns)},
                )
            )

    # R4 — Activity after logout without subsequent login
    if cfg.activity_after_logout_enabled:
        for actor, evs in by_actor.items():
            after_logout_events: list[Event] = []
            logged_out = False
            for ev in evs:
                if _is_login(ev):
                    logged_out = False
                elif _is_logout(ev):
                    logged_out = True
                elif logged_out:
                    after_logout_events.append(ev)
            if after_logout_events:
                candidates.append(
                    RuleFindingCandidate(
                        fingerprint=f"rule:R4:{actor.lower()}",
                        rule_id="R4",
                        rule_name="Activity after logout",
                        severity="medium",
                        title=f"Pattern to review: Activity after logout for '{actor}' (R4)",
                        explanation_body=(
                            f"Found {len(after_logout_events)} event(s) for account '{actor}' occurring after "
                            "a recorded logout without an intervening login event."
                        ),
                        event_ids=[e.id for e in after_logout_events],
                        details={"account": actor, "count": len(after_logout_events)},
                    )
                )

    # R5 — Activity burst: >= N events by one account within M minutes
    win_r5 = timedelta(minutes=cfg.burst_window_minutes)
    for actor, evs in by_actor.items():
        best_slice = []
        left = 0
        for right in range(len(evs)):
            t_right = _ensure_utc(evs[right].normalized_timestamp_utc)  # type: ignore[arg-type]
            while (
                left <= right
                and t_right - _ensure_utc(evs[left].normalized_timestamp_utc) > win_r5  # type: ignore[arg-type]
            ):
                left += 1
            window_slice = evs[left : right + 1]
            if len(window_slice) >= cfg.burst_min_events and len(window_slice) > len(best_slice):
                best_slice = window_slice
        if best_slice:
            candidates.append(
                RuleFindingCandidate(
                    fingerprint=f"rule:R5:{actor.lower()}",
                    rule_id="R5",
                    rule_name="Activity burst",
                    severity="low",
                    title=f"Pattern to review: Activity burst for '{actor}' ({len(best_slice)} events) (R5)",
                    explanation_body=(
                        f"Account '{actor}' recorded {len(best_slice)} events within {cfg.burst_window_minutes} "
                        f"minute(s) (configured threshold: {cfg.burst_min_events} events in {cfg.burst_window_minutes}m)."
                    ),
                    event_ids=[e.id for e in best_slice],
                    details={"account": actor, "burst_count": len(best_slice)},
                )
            )

    # R6 — Quiet gap: >= X hours between consecutive events for one account
    gap_threshold = timedelta(hours=cfg.quiet_gap_hours)
    for actor, evs in by_actor.items():
        longest_hours = 0.0
        gap_pair: list[Event] = []
        for i in range(1, len(evs)):
            t1 = _ensure_utc(evs[i - 1].normalized_timestamp_utc)  # type: ignore[arg-type]
            t2 = _ensure_utc(evs[i].normalized_timestamp_utc)  # type: ignore[arg-type]
            diff = t2 - t1
            if diff >= gap_threshold:
                hrs = diff.total_seconds() / 3600.0
                if hrs > longest_hours:
                    longest_hours = hrs
                    gap_pair = [evs[i - 1], evs[i]]
        if gap_pair:
            candidates.append(
                RuleFindingCandidate(
                    fingerprint=f"rule:R6:{actor.lower()}",
                    rule_id="R6",
                    rule_name="Quiet gap",
                    severity="info",
                    title=f"Pattern to review: Quiet gap of {longest_hours:.1f}h for '{actor}' (R6)",
                    explanation_body=(
                        f"Observed a {longest_hours:.2f}-hour gap between consecutive recorded events for "
                        f"account '{actor}' (threshold: {cfg.quiet_gap_hours:g} hour(s))."
                    ),
                    event_ids=[e.id for e in gap_pair],
                    details={"account": actor, "gap_hours": round(longest_hours, 2)},
                )
            )

    # R7 — Outside working hours (in case default timezone)
    tz = _resolve_tz(case.default_timezone)
    off_hours_events: list[Event] = []
    for ev in ordered:
        local_dt = _ensure_utc(ev.normalized_timestamp_utc).astimezone(tz)  # type: ignore[arg-type]
        hr = local_dt.hour
        in_hours = (
            cfg.work_hours_start <= hr < cfg.work_hours_end
            if cfg.work_hours_start < cfg.work_hours_end
            else not (cfg.work_hours_end <= hr < cfg.work_hours_start)
        )
        if not in_hours:
            off_hours_events.append(ev)
    if off_hours_events:
        candidates.append(
            RuleFindingCandidate(
                fingerprint="rule:R7:outside_working_hours",
                rule_id="R7",
                rule_name="Outside working hours",
                severity="info",
                title=f"Pattern to review: {len(off_hours_events)} event(s) outside working hours (R7)",
                explanation_body=(
                    f"{len(off_hours_events)} of {len(ordered)} valid event(s) occurred outside the "
                    f"configured working hours ({cfg.work_hours_start:02d}:00–{cfg.work_hours_end:02d}:00 "
                    f"in {case.default_timezone or 'UTC'})."
                ),
                event_ids=[e.id for e in off_hours_events[:50]],
                details={
                    "count": len(off_hours_events),
                    "work_hours_start": cfg.work_hours_start,
                    "work_hours_end": cfg.work_hours_end,
                    "timezone": case.default_timezone or "UTC",
                },
            )
        )

    # R8 — Access then download within window where supported identifiers match
    win_r8 = timedelta(minutes=cfg.access_download_window_minutes)
    access_events = [e for e in ordered if _is_file_access(e)]
    download_events = [e for e in ordered if _is_download(e)]
    matched_r8_ids: list[uuid.UUID] = []
    matched_pairs = 0
    for acc in access_events:
        t_acc = _ensure_utc(acc.normalized_timestamp_utc)  # type: ignore[arg-type]
        for dl in download_events:
            t_dl = _ensure_utc(dl.normalized_timestamp_utc)  # type: ignore[arg-type]
            if not (timedelta(0) <= (t_dl - t_acc) <= win_r8):
                continue
            # Match cleanly on account first, else exact device/IP match
            same_actor = (
                bool(acc.actor_identifier and dl.actor_identifier)
                and acc.actor_identifier.strip().lower() == dl.actor_identifier.strip().lower()  # type: ignore[union-attr]
            )
            same_device_or_ip = (
                (bool(acc.device_identifier and dl.device_identifier) and acc.device_identifier == dl.device_identifier)
                or (bool(acc.source_ip and dl.source_ip) and acc.source_ip == dl.source_ip)
            )
            if same_actor or same_device_or_ip:
                matched_pairs += 1
                if acc.id not in matched_r8_ids:
                    matched_r8_ids.append(acc.id)
                if dl.id not in matched_r8_ids:
                    matched_r8_ids.append(dl.id)
    if matched_pairs > 0:
        candidates.append(
            RuleFindingCandidate(
                fingerprint="rule:R8:access_then_download",
                rule_id="R8",
                rule_name="Access then download",
                severity="medium",
                title=f"Pattern to review: File access followed by download ({matched_pairs} pair(s)) (R8)",
                explanation_body=(
                    f"Detected {matched_pairs} pair(s) where a file access event was followed by a download "
                    f"within {cfg.access_download_window_minutes} minute(s) with matching account or IP/device."
                ),
                event_ids=matched_r8_ids[:50],
                details={"matched_pairs": matched_pairs},
            )
        )

    return candidates, cfg


def apply_pattern_rules_to_findings(
    db: Session,
    *,
    case: InvestigationCase,
    valid_events: list[Event],
    existing_by_fp: dict[str, Finding],
    active_fingerprints: set[str],
    upsert_fn: Any,
) -> tuple[int, RuleThresholds]:
    """Evaluate R1-R8 rules and upsert deterministic Findings preserving review state."""
    candidates, cfg = evaluate_pattern_rules(case=case, valid_events=valid_events)
    thresholds_dict = cfg.model_dump()
    for cand in candidates:
        active_fingerprints.add(cand.fingerprint)
        description = _format_rule_description(cand.explanation_body)
        details_payload = {
            "rule_id": cand.rule_id,
            "rule_name": cand.rule_name,
            "event_ids": [str(eid) for eid in cand.event_ids],
            "thresholds_used": thresholds_dict,
            **cand.details,
        }
        upsert_fn(
            db,
            existing_by_fp=existing_by_fp,
            case_id=case.id,
            fingerprint=cand.fingerprint,
            finding_type=f"pattern_rule_{cand.rule_id.lower()}",
            severity=cand.severity,
            title=cand.title,
            description=description,
            event_id=cand.event_ids[0] if cand.event_ids else None,
            details_json=details_payload,
        )
    return len(candidates), cfg

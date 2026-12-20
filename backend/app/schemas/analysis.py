"""Pydantic schemas for Correlation, Duplicate Detection, Entities, and Findings."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

FindingReviewStatus = Literal["open", "verified", "dismissed", "needs_follow_up"]
FindingSeverity = Literal["info", "low", "medium", "high"]


class EntitySummaryResponse(BaseModel):
    """Exact identifier observed across case events."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    case_id: uuid.UUID
    entity_type: str
    identifier_value: str
    display_label: str | None
    event_count: int
    source_file_count: int = 0
    source_filenames: list[str] = Field(default_factory=list)
    first_seen_utc: datetime | None
    last_seen_utc: datetime | None
    epistemic_note: str = (
        "Exact identifier match only; shared identifiers represent investigative "
        "correlation leads and do not prove identity or attribution."
    )


class EntityDetailEventItem(BaseModel):
    """Event linked to a correlated entity."""

    event_id: uuid.UUID
    evidence_file_id: uuid.UUID
    source_filename: str
    record_index: int
    role: str
    raw_timestamp: str | None
    normalized_timestamp_utc: datetime | None
    event_type: str | None
    summary: str | None
    duplicate_group_id: str | None


class EntityDetailResponse(BaseModel):
    """Detailed correlated entity with all linked events."""

    entity: EntitySummaryResponse
    events: list[EntityDetailEventItem]


class FindingResponse(BaseModel):
    """Data-quality, duplicate, or correlation finding for investigator review."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    case_id: uuid.UUID
    evidence_file_id: uuid.UUID | None
    event_id: uuid.UUID | None
    entity_id: uuid.UUID | None
    finding_type: str
    severity: str
    title: str
    description: str
    details_json: dict[str, Any] | None
    review_status: str
    reviewer_notes: str | None
    created_at: datetime
    updated_at: datetime


class FindingReviewRequest(BaseModel):
    """Investigator review decision for a finding."""

    review_status: FindingReviewStatus
    reviewer_notes: str | None = Field(default=None, max_length=4000)


class CaseAnalysisResponse(BaseModel):
    """Summary returned after running deterministic duplicate detection, correlation, and findings."""

    case_id: uuid.UUID
    analyzed_events_count: int
    duplicate_groups_count: int
    flagged_duplicate_events_count: int
    entities_count: int
    cross_source_entities_count: int
    findings_total: int
    findings_by_type: dict[str, int]
    message: str


class RuleThresholds(BaseModel):
    """Configurable deterministic rule thresholds stored per case."""

    many_addresses_min_ips: int = Field(default=3, ge=2, le=20)
    many_addresses_window_minutes: int = Field(default=30, ge=1, le=1440)
    shared_device_min_accounts: int = Field(default=2, ge=2, le=20)
    shared_device_window_minutes: int = Field(default=30, ge=1, le=1440)
    txn_without_login_lookback_hours: float = Field(default=4.0, ge=0.25, le=48.0)
    activity_after_logout_enabled: bool = Field(default=True)
    burst_min_events: int = Field(default=8, ge=3, le=200)
    burst_window_minutes: int = Field(default=5, ge=1, le=120)
    quiet_gap_hours: float = Field(default=2.0, ge=0.25, le=72.0)
    work_hours_start: int = Field(default=8, ge=0, le=23)
    work_hours_end: int = Field(default=20, ge=1, le=24)
    access_download_window_minutes: int = Field(default=15, ge=1, le=240)


class RuleDescriptor(BaseModel):
    """Human-readable registry entry describing a deterministic pattern rule."""

    rule_id: str
    name: str
    summary: str


class RuleSettingsResponse(BaseModel):
    """Current rule thresholds, default thresholds, and rule registry descriptions."""

    case_id: uuid.UUID
    case_timezone: str
    thresholds: RuleThresholds
    defaults: RuleThresholds
    rules: list[RuleDescriptor]

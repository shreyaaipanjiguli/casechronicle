"""Pydantic schemas for Unified Timeline, Event Detail, Raw Source Inspection, and Invalid Records."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel


class TimelineEvidenceOption(BaseModel):
    """Evidence file option available for timeline filtering."""

    id: uuid.UUID
    original_filename: str


class TimelineAvailableFilters(BaseModel):
    """Real filter options derived from case records."""

    evidence_files: list[TimelineEvidenceOption]
    event_types: list[str]


class TimelineEventItem(BaseModel):
    """Single chronological event entry in the unified timeline."""

    id: uuid.UUID
    case_id: uuid.UUID
    evidence_file_id: uuid.UUID
    source_filename: str
    record_index: int
    raw_timestamp: str | None
    normalized_timestamp_utc: datetime | None
    source_timezone_used: str | None
    timestamp_status: str
    parse_status: str
    external_event_id: str | None
    event_type: str | None
    actor_identifier: str | None
    target_identifier: str | None
    source_ip: str | None
    device_identifier: str | None
    transaction_id: str | None
    summary: str | None
    duplicate_group_id: str | None
    is_bookmarked: bool = False


class TimelineResponse(BaseModel):
    """Paginated chronological timeline response."""

    case_id: uuid.UUID
    total: int
    page: int
    page_size: int
    total_pages: int
    order: Literal["asc", "desc"]
    available_filters: TimelineAvailableFilters
    items: list[TimelineEventItem]


class ExtractedIdentifiers(BaseModel):
    """Normalized identifiers extracted from an event."""

    user: str | None = None
    target: str | None = None
    ip: str | None = None
    device: str | None = None
    transaction: str | None = None
    event_id: str | None = None


class OriginalRecordReference(BaseModel):
    """Traceability pointer back to the preserved source file and record index."""

    evidence_file_id: uuid.UUID
    original_filename: str
    sha256_hash: str
    record_index: int


class LinkedEntitySummary(BaseModel):
    """Correlated exact-identifier entity linked to an event."""

    entity_id: uuid.UUID
    entity_type: str
    identifier_value: str
    role: str
    event_count: int


class EventDetailResponse(BaseModel):
    """Detailed event metadata scoped to its case and preserved evidence source."""

    id: uuid.UUID
    case_id: uuid.UUID
    evidence_file_id: uuid.UUID
    source_filename: str
    record_index: int
    raw_timestamp: str | None
    normalized_timestamp_utc: datetime | None
    source_timezone_used: str | None
    timestamp_status: str
    parse_status: str
    parse_error: str | None
    event_type: str | None
    extracted_identifiers: ExtractedIdentifiers
    summary: str | None
    duplicate_group_id: str | None
    is_bookmarked: bool = False
    original_record_reference: OriginalRecordReference
    linked_entities: list[LinkedEntitySummary]


class RawEventInspectionResponse(BaseModel):
    """Exact untouched original source record associated with an event."""

    event_id: uuid.UUID
    case_id: uuid.UUID
    evidence_file_id: uuid.UUID
    original_filename: str
    evidence_sha256: str
    record_index: int
    raw_timestamp: str | None
    source_verification: str
    raw_record: dict[str, Any]


class InvalidRecordItem(BaseModel):
    """Quarantined event or structurally invalid record preserved from intake."""

    event_id: uuid.UUID
    case_id: uuid.UUID
    evidence_file_id: uuid.UUID
    source_filename: str
    record_index: int
    raw_timestamp: str | None
    timestamp_status: str
    parse_status: str
    parse_error: str | None
    raw_record: dict[str, Any]


class InvalidRecordsBreakdown(BaseModel):
    """Counts of quarantined records by failure category."""

    missing_timestamps: int
    invalid_timestamps: int
    timezone_required: int
    ambiguous_dst: int
    nonexistent_dst: int
    structural_errors: int


class InvalidRecordsResponse(BaseModel):
    """Paginated invalid/quarantined records view for a case."""

    case_id: uuid.UUID
    total: int
    page: int
    page_size: int
    total_pages: int
    breakdown: InvalidRecordsBreakdown
    items: list[InvalidRecordItem]

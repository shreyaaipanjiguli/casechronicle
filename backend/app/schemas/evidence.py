"""Pydantic schemas for Evidence Upload, Preview, Field Mapping, Validation, and Import."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class EvidenceFileResponse(BaseModel):
    """Serialized evidence artifact metadata (internal storage path is never exposed as public URL)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    case_id: uuid.UUID
    original_filename: str
    file_format: str
    mime_type: str | None
    file_size_bytes: int
    sha256_hash: str
    upload_status: str
    validation_error: str | None
    total_records: int
    valid_records: int
    invalid_records: int
    uploaded_at: datetime
    clock_offset_seconds: int = 0
    integrity_note: str = (
        "SHA-256 is computed over original uploaded bytes inside CaseChronicle; "
        "it verifies internal byte integrity, not legal authenticity."
    )


class EvidenceUploadResponse(BaseModel):
    """Response for multi-file evidence upload."""

    case_id: uuid.UUID
    uploaded_count: int
    files: list[EvidenceFileResponse]


class PreviewRecordItem(BaseModel):
    """Single source record returned in evidence preview."""

    record_index: int
    raw_record: dict[str, Any]
    is_structurally_valid: bool
    parse_error: str | None = None


class EvidencePreviewResponse(BaseModel):
    """Real preview generated from preserved uploaded bytes."""

    evidence: EvidenceFileResponse
    total_records: int
    structurally_valid_records: int
    structurally_invalid_records: int
    detected_headers: list[str]
    limit: int
    offset: int
    records: list[PreviewRecordItem]
    invalid_records: list[PreviewRecordItem]


class FieldSuggestionItem(BaseModel):
    """Deterministic advisory mapping suggestion with reason and confidence."""

    source_field: str
    confidence: str
    score: float
    reason: str
    verified: bool = False


class ReusableMappingHint(BaseModel):
    """Confirmed mapping from another evidence file in the same case."""

    source_evidence_id: uuid.UUID
    source_filename: str
    source_timezone: str | None
    mapping: dict[str, str]
    overlap_count: int


class UnixTimestampHint(BaseModel):
    """Deterministic hint when sample values resemble numeric Unix epoch timestamps."""

    suggested_format: Literal["unix_seconds", "unix_milliseconds"]
    sample_raw: str
    sample_utc_preview: str
    explanation: str


class FieldMappingResponse(BaseModel):
    """Current mapping state, auto-detected suggestions, sample values, and reusable mappings."""

    evidence_id: uuid.UUID
    detected_headers: list[str]
    sample_values: dict[str, list[str]] = Field(default_factory=dict)
    suggestions: dict[str, FieldSuggestionItem]
    mapping: dict[str, str]
    source_timezone: str | None
    timestamp_format: str | None = None
    clock_offset_seconds: int = 0
    unix_timestamp_hint: UnixTimestampHint | None = None
    is_confirmed: bool
    confirmed_at: datetime | None
    reusable_mappings: list[ReusableMappingHint]
    available_timezones: list[str]


class FieldMappingUpdateRequest(BaseModel):
    """Investigator-submitted manual or confirmed field mapping."""

    mapping: dict[str, str | None] = Field(default_factory=dict)
    source_timezone: str | None = None
    timestamp_format: Literal["iso_or_text", "unix_seconds", "unix_milliseconds"] | None = None
    clock_offset_seconds: int = Field(default=0, ge=-86400, le=86400)
    confirm: bool = True


class ValidationRecordDiagnostic(BaseModel):
    """Per-record diagnostic produced during validation or import."""

    record_index: int
    raw_timestamp: str | None
    normalized_timestamp_utc: datetime | None
    timestamp_status: str
    parse_status: str
    error: str | None = None
    raw_record: dict[str, Any]


class ValidationSummaryRequest(BaseModel):
    """Optional draft mapping/timezone overrides for dry-run validation preview."""

    mapping: dict[str, str | None] | None = None
    source_timezone: str | None = None
    timestamp_format: Literal["iso_or_text", "unix_seconds", "unix_milliseconds"] | None = None
    clock_offset_seconds: int | None = Field(default=None, ge=-86400, le=86400)


class ValidationSummaryResponse(BaseModel):
    """Deterministic processing validation summary prior to importing events."""

    evidence_id: uuid.UUID
    total_records: int
    valid_records: int
    invalid_records: int
    missing_timestamps: int
    invalid_timestamps: int
    ambiguous_timestamps: int
    nonexistent_timestamps: int
    timezone_required_timestamps: int
    structural_errors: int
    detected_mappings: dict[str, str]
    confirmed_mappings: dict[str, str]
    is_mapping_confirmed: bool
    source_timezone: str | None
    requires_timezone_selection: bool
    ready_for_import: bool
    issues: list[ValidationRecordDiagnostic]
    sample_normalized: list[ValidationRecordDiagnostic]


class ImportSummaryResponse(BaseModel):
    """Summary returned after idempotent transactional import of evidence records."""

    evidence: EvidenceFileResponse
    validation: ValidationSummaryResponse
    imported_events_count: int
    valid_events_count: int
    quarantined_events_count: int
    message: str

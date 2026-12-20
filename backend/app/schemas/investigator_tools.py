"""Pydantic schemas for Event Bookmarks (Key Events) and Evidence Integrity Verification."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class BookmarkUpsertRequest(BaseModel):
    """Create or update an investigator bookmark on a timeline event."""

    event_id: uuid.UUID
    note: str | None = Field(default=None, max_length=2000)


class BookmarkItemResponse(BaseModel):
    """Serialized Key Event bookmark paired with event summary fields."""

    id: uuid.UUID
    case_id: uuid.UUID
    event_id: uuid.UUID
    note: str | None
    created_at: datetime
    source_filename: str
    record_index: int
    raw_timestamp: str | None
    normalized_timestamp_utc: datetime | None
    event_type: str | None
    actor_identifier: str | None
    source_ip: str | None
    device_identifier: str | None
    transaction_id: str | None
    summary: str | None


class EvidenceVerifyFileItem(BaseModel):
    """Per-file SHA-256 verification status on disk."""

    evidence_id: uuid.UUID
    original_filename: str
    expected_sha256: str
    actual_sha256: str | None
    status: Literal["OK", "MISMATCH", "MISSING"]
    detail: str


class EvidenceVerifyResponse(BaseModel):
    """Aggregated integrity verification result across all files in a case."""

    case_id: uuid.UUID
    checked_at_utc: datetime
    total_files: int
    ok_count: int
    mismatch_count: int
    missing_count: int
    all_ok: bool
    files: list[EvidenceVerifyFileItem]

"""Pydantic schemas for Quick Import and One-Click Demo Loader."""

import uuid
from typing import Literal

from pydantic import BaseModel, Field


class QuickImportAnswers(BaseModel):
    """Investigator-provided answers for a single evidence file during Quick Import."""

    timestamp_column: str | None = None
    source_timezone: str | None = None
    timestamp_format: Literal["iso_or_text", "unix_seconds", "unix_milliseconds"] | None = None
    mapping_overrides: dict[str, str | None] = Field(default_factory=dict)


class QuickImportRequest(BaseModel):
    """Request payload for guided one-step Quick Import across one or more evidence files."""

    evidence_ids: list[uuid.UUID] = Field(..., min_length=1, max_length=20)
    answers: dict[uuid.UUID, QuickImportAnswers] = Field(default_factory=dict)
    default_timezone: str | None = None
    auto_accept_high_confidence: bool = True


class QuickImportQuestion(BaseModel):
    """Single focused investigator question when deterministic inspection cannot safely auto-proceed."""

    question_type: Literal[
        "select_timestamp_column",
        "select_timezone",
        "confirm_timestamp_unit",
    ]
    prompt: str
    explanation: str
    options: list[str] = Field(default_factory=list)
    recommended_value: str | None = None
    sample_values: dict[str, list[str]] = Field(default_factory=dict)


class QuickImportFileResult(BaseModel):
    """Per-file outcome from Quick Import including usable counts, assumptions, and questions."""

    evidence_id: uuid.UUID
    filename: str
    status: Literal["done", "needs_input", "error"]
    total_records: int
    usable_records: int
    attention_records: int
    assumptions: list[str] = Field(default_factory=list)
    questions: list[QuickImportQuestion] = Field(default_factory=list)
    applied_mapping: dict[str, str] = Field(default_factory=dict)
    source_timezone: str | None = None
    timestamp_format: str | None = None
    message: str


class QuickImportResponse(BaseModel):
    """Aggregated Quick Import outcome across requested evidence files."""

    case_id: uuid.UUID
    status: Literal["done", "needs_input"]
    total_files: int
    completed_files: int
    needs_input_files: int
    files: list[QuickImportFileResult]


class DemoLoadRequest(BaseModel):
    """Optional configuration for loading the real demo investigation."""

    force_new: bool = False


class DemoLoadResponse(BaseModel):
    """Summary returned after loading and processing the real demo investigation."""

    case_id: uuid.UUID
    case_number: str
    title: str
    reused_existing: bool = False
    is_fictional_sample: bool = True
    evidence_count: int
    imported_events_count: int
    attention_records_count: int
    entities_count: int
    findings_count: int
    message: str

"""Pydantic schemas for Case Management endpoints."""

import uuid
from datetime import datetime
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field, field_validator

CaseStatus = Literal["open", "in_review", "closed", "archived"]


def _validate_timezone_name(value: str) -> str:
    cleaned = value.strip()
    try:
        ZoneInfo(cleaned)
    except (ZoneInfoNotFoundError, KeyError, ValueError) as exc:
        raise ValueError(f"Invalid IANA timezone: '{value}'.") from exc
    return cleaned


class CaseCreate(BaseModel):
    """Request body for creating a new investigation case."""

    title: str = Field(..., min_length=2, max_length=255)
    description: str | None = Field(default=None, max_length=4000)
    case_number: str | None = Field(default=None, min_length=2, max_length=64)
    default_timezone: str = Field(default="UTC", max_length=64)

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Case title must contain at least 2 non-whitespace characters.")
        return cleaned

    @field_validator("case_number")
    @classmethod
    def strip_case_number(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("default_timezone")
    @classmethod
    def validate_timezone(cls, value: str) -> str:
        return _validate_timezone_name(value)


class CaseUpdate(BaseModel):
    """Request body for updating an existing investigation case."""

    title: str | None = Field(default=None, min_length=2, max_length=255)
    description: str | None = Field(default=None, max_length=4000)
    case_number: str | None = Field(default=None, min_length=2, max_length=64)
    status: CaseStatus | None = None
    default_timezone: str | None = Field(default=None, max_length=64)

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Case title must contain at least 2 non-whitespace characters.")
        return cleaned

    @field_validator("case_number")
    @classmethod
    def strip_case_number(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Case reference must contain at least 2 characters.")
        return cleaned

    @field_validator("default_timezone")
    @classmethod
    def validate_timezone(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_timezone_name(value)


class CaseResponse(BaseModel):
    """Serialized investigation case with real database-derived counts."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    case_number: str
    title: str
    description: str | None
    status: str
    default_timezone: str
    evidence_count: int = 0
    valid_events_count: int = 0
    invalid_records_count: int = 0
    findings_count: int = 0
    entities_count: int = 0
    created_at: datetime
    updated_at: datetime
    archived_at: datetime | None = None


class CaseArchiveResponse(BaseModel):
    """Response payload for archiving a case under the non-destructive policy."""

    case: CaseResponse
    message: str
    policy: str


class AuditLogResponse(BaseModel):
    """Serialized audit trail record."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    case_id: uuid.UUID | None
    action: str
    actor: str
    entity_type: str | None
    entity_id: str | None
    details_json: dict | None
    created_at: datetime

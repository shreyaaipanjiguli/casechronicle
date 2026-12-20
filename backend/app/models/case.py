"""InvestigationCase ORM model."""

from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampMixin, UTCDateTime, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.audit import AuditLog
    from app.models.entity import Entity
    from app.models.event import Event
    from app.models.evidence import EvidenceFile
    from app.models.finding import Finding


class InvestigationCase(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Top-level forensic investigation workspace."""

    __tablename__ = "investigation_cases"

    case_number: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="open", nullable=False, index=True)
    default_timezone: Mapped[str] = mapped_column(String(64), default="UTC", nullable=False)
    analysis_settings_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    archived_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)

    evidence_files: Mapped[list["EvidenceFile"]] = relationship(
        back_populates="case",
        cascade="all, delete-orphan",
    )
    events: Mapped[list["Event"]] = relationship(
        back_populates="case",
        cascade="all, delete-orphan",
    )
    entities: Mapped[list["Entity"]] = relationship(
        back_populates="case",
        cascade="all, delete-orphan",
    )
    findings: Mapped[list["Finding"]] = relationship(
        back_populates="case",
        cascade="all, delete-orphan",
    )
    audit_logs: Mapped[list["AuditLog"]] = relationship(
        back_populates="case",
        cascade="all, delete-orphan",
    )

"""Event ORM model."""

import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import CreatedAtMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.case import InvestigationCase
    from app.models.entity import EventEntity
    from app.models.evidence import EvidenceFile
    from app.models.finding import Finding


class Event(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    """Normalized timeline event linked back to its untouched raw evidence record."""

    __tablename__ = "events"
    __table_args__ = (
        UniqueConstraint("evidence_file_id", "record_index", name="uq_events_evidence_record_index"),
    )

    case_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("investigation_cases.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    evidence_file_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("evidence_files.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    record_index: Mapped[int] = mapped_column(Integer, nullable=False)
    raw_timestamp: Mapped[str | None] = mapped_column(String(255), nullable=True)
    normalized_timestamp_utc: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
        index=True,
    )
    source_timezone_used: Mapped[str | None] = mapped_column(String(64), nullable=True)
    timestamp_status: Mapped[str] = mapped_column(
        String(32), default="valid", server_default="valid", nullable=False, index=True
    )
    parse_status: Mapped[str] = mapped_column(String(32), default="valid", nullable=False, index=True)
    parse_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    external_event_id: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    event_type: Mapped[str | None] = mapped_column(String(128), nullable=True, index=True)
    actor_identifier: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    target_identifier: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    source_ip: Mapped[str | None] = mapped_column(String(128), nullable=True, index=True)
    device_identifier: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    transaction_id: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    raw_record_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    duplicate_group_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)

    case: Mapped["InvestigationCase"] = relationship(back_populates="events")
    evidence_file: Mapped["EvidenceFile"] = relationship(back_populates="events")
    findings: Mapped[list["Finding"]] = relationship(back_populates="event")
    entity_links: Mapped[list["EventEntity"]] = relationship(
        back_populates="event",
        cascade="all, delete-orphan",
    )

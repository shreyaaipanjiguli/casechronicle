"""FieldMapping ORM model."""

import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import JSON, Boolean, ForeignKey, Integer, String, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampMixin, UTCDateTime, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.evidence import EvidenceFile


class FieldMapping(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Detected and analyst-confirmed column mappings for an evidence file."""

    __tablename__ = "field_mappings"
    __table_args__ = (
        UniqueConstraint("evidence_file_id", name="uq_field_mappings_evidence_file_id"),
    )

    evidence_file_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("evidence_files.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    detected_headers_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    suggestions_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    mapping_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    source_timezone: Mapped[str | None] = mapped_column(String(64), nullable=True)
    timestamp_format: Mapped[str | None] = mapped_column(String(32), nullable=True)
    clock_offset_seconds: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    is_confirmed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    confirmed_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)

    evidence_file: Mapped["EvidenceFile"] = relationship(back_populates="field_mappings")

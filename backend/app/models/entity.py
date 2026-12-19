"""Entity and EventEntity ORM models for exact identifier correlation."""

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, Integer, String, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import CreatedAtMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.case import InvestigationCase
    from app.models.event import Event
    from app.models.finding import Finding


class Entity(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    """Exact identifier observed across investigation events (never claims identity proof)."""

    __tablename__ = "entities"
    __table_args__ = (
        UniqueConstraint(
            "case_id",
            "entity_type",
            "identifier_value",
            name="uq_entities_case_type_value",
        ),
    )

    case_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("investigation_cases.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    entity_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    identifier_value: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    display_label: Mapped[str | None] = mapped_column(String(255), nullable=True)
    event_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    first_seen_utc: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_seen_utc: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    case: Mapped["InvestigationCase"] = relationship(back_populates="entities")
    event_links: Mapped[list["EventEntity"]] = relationship(
        back_populates="entity",
        cascade="all, delete-orphan",
    )
    findings: Mapped[list["Finding"]] = relationship(back_populates="entity")


class EventEntity(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    """Link table connecting correlated Event records to exact Entity identifiers."""

    __tablename__ = "event_entities"
    __table_args__ = (
        UniqueConstraint(
            "entity_id",
            "event_id",
            "role",
            name="uq_event_entities_entity_event_role",
        ),
    )

    case_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("investigation_cases.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    entity_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("entities.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("events.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role: Mapped[str] = mapped_column(String(32), nullable=False)

    entity: Mapped["Entity"] = relationship(back_populates="event_links")
    event: Mapped["Event"] = relationship(back_populates="entity_links")

"""EventBookmark ORM model for key events bookmarked by investigators."""

import uuid
from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import CreatedAtMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.case import InvestigationCase
    from app.models.event import Event


class EventBookmark(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    """Investigator bookmark highlighting an important timeline event."""

    __tablename__ = "event_bookmarks"
    __table_args__ = (
        UniqueConstraint("case_id", "event_id", name="uq_event_bookmarks_case_event"),
    )

    case_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("investigation_cases.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("events.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    note: Mapped[str | None] = mapped_column(Text, nullable=True)

    case: Mapped["InvestigationCase"] = relationship()
    event: Mapped["Event"] = relationship()

"""phase_e_f_rules_offset_bookmarks

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-12-19 19:15:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b2c3d4e5f6a7"
down_revision: Union[str, Sequence[str], None] = "a1b2c3d4e5f6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add analysis_settings_json, clock_offset_seconds, and event_bookmarks table idempotently."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    case_cols = {c["name"] for c in inspector.get_columns("investigation_cases")}
    if "analysis_settings_json" not in case_cols:
        op.add_column(
            "investigation_cases",
            sa.Column("analysis_settings_json", sa.JSON(), nullable=True),
        )

    map_cols = {c["name"] for c in inspector.get_columns("field_mappings")}
    if "clock_offset_seconds" not in map_cols:
        op.add_column(
            "field_mappings",
            sa.Column(
                "clock_offset_seconds",
                sa.Integer(),
                server_default="0",
                nullable=False,
            ),
        )

    if not inspector.has_table("event_bookmarks"):
        op.create_table(
            "event_bookmarks",
            sa.Column("case_id", sa.Uuid(), nullable=False),
            sa.Column("event_id", sa.Uuid(), nullable=False),
            sa.Column("note", sa.Text(), nullable=True),
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(
                ["case_id"],
                ["investigation_cases.id"],
                name=op.f("fk_event_bookmarks_case_id_investigation_cases"),
                ondelete="CASCADE",
            ),
            sa.ForeignKeyConstraint(
                ["event_id"],
                ["events.id"],
                name=op.f("fk_event_bookmarks_event_id_events"),
                ondelete="CASCADE",
            ),
            sa.PrimaryKeyConstraint("id", name=op.f("pk_event_bookmarks")),
            sa.UniqueConstraint("case_id", "event_id", name="uq_event_bookmarks_case_event"),
        )
    bm_indexes = {idx["name"] for idx in inspector.get_indexes("event_bookmarks")}
    if op.f("ix_event_bookmarks_case_id") not in bm_indexes:
        op.create_index(
            op.f("ix_event_bookmarks_case_id"),
            "event_bookmarks",
            ["case_id"],
            unique=False,
        )
    if op.f("ix_event_bookmarks_event_id") not in bm_indexes:
        op.create_index(
            op.f("ix_event_bookmarks_event_id"),
            "event_bookmarks",
            ["event_id"],
            unique=False,
        )


def downgrade() -> None:
    """Revert analysis_settings_json, clock_offset_seconds, and event_bookmarks."""
    op.drop_index(op.f("ix_event_bookmarks_event_id"), table_name="event_bookmarks")
    op.drop_index(op.f("ix_event_bookmarks_case_id"), table_name="event_bookmarks")
    op.drop_table("event_bookmarks")
    op.drop_column("field_mappings", "clock_offset_seconds")
    op.drop_column("investigation_cases", "analysis_settings_json")

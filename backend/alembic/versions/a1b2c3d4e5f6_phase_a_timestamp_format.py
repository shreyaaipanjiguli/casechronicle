"""phase_a_timestamp_format

Revision ID: a1b2c3d4e5f6
Revises: c747661eb0b7
Create Date: 2026-12-19 19:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, Sequence[str], None] = "c747661eb0b7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add nullable timestamp_format column to field_mappings."""
    op.add_column(
        "field_mappings",
        sa.Column("timestamp_format", sa.String(length=32), nullable=True),
    )


def downgrade() -> None:
    """Remove timestamp_format column from field_mappings."""
    op.drop_column("field_mappings", "timestamp_format")

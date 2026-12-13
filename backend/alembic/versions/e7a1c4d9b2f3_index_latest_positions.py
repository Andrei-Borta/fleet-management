"""Index the latest fix of each machine.

The maps read every machine's latest position every few seconds while the GPS simulator adds
about 21,600 fixes an hour; this index keeps that lookup fast over a demo day.

Revision ID: e7a1c4d9b2f3
Revises: c3f9a1e2b7d4
Create Date: 2026-12-13
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e7a1c4d9b2f3"
down_revision: str | None = "c3f9a1e2b7d4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index(
        "ix_equipment_positions_latest",
        "equipment_positions",
        ["equipment_id", sa.text("recorded_at DESC"), sa.text("id DESC")],
    )


def downgrade() -> None:
    op.drop_index("ix_equipment_positions_latest", table_name="equipment_positions")

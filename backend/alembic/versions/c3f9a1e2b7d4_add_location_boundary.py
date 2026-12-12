"""add a work-area polygon to locations

Revision ID: c3f9a1e2b7d4
Revises: 8d2f4b6a1c57
"""

import sqlalchemy as sa
from alembic import op

revision = "c3f9a1e2b7d4"
down_revision = "8d2f4b6a1c57"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("locations", sa.Column("boundary", sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column("locations", "boundary")

"""demo2 review fixes: site archive and planned intervention start

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-12-10 12:05:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "b2c3d4e5f6a7"
down_revision = "a1b2c3d4e5f6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "sites",
        sa.Column("archived", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    # Without dropping the server default, the database would still fill started_at on insert.
    op.alter_column(
        "service_interventions",
        "started_at",
        existing_type=sa.DateTime(timezone=True),
        nullable=True,
        server_default=None,
    )
    op.execute("UPDATE service_interventions SET started_at = NULL WHERE status = 'planned'")


def downgrade() -> None:
    op.execute("UPDATE service_interventions SET started_at = now() WHERE started_at IS NULL")
    op.alter_column(
        "service_interventions",
        "started_at",
        existing_type=sa.DateTime(timezone=True),
        nullable=False,
        server_default=sa.text("now()"),
    )
    op.drop_column("sites", "archived")

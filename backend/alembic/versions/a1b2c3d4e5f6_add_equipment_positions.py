"""add equipment positions

Revision ID: a1b2c3d4e5f6
Revises: 4c1e7a9b2d30
Create Date: 2026-12-10 12:00:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "a1b2c3d4e5f6"
down_revision = "4c1e7a9b2d30"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "equipment_positions",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("equipment_id", sa.Integer(), nullable=False),
        sa.Column("lat", sa.Numeric(precision=9, scale=6), nullable=False),
        sa.Column("lng", sa.Numeric(precision=9, scale=6), nullable=False),
        sa.Column(
            "recorded_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("lat BETWEEN -90 AND 90", name="ck_equipment_positions_lat"),
        sa.CheckConstraint("lng BETWEEN -180 AND 180", name="ck_equipment_positions_lng"),
        sa.ForeignKeyConstraint(["equipment_id"], ["equipment.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_equipment_positions_equipment_id"),
        "equipment_positions",
        ["equipment_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_equipment_positions_recorded_at"),
        "equipment_positions",
        ["recorded_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_equipment_positions_recorded_at"), table_name="equipment_positions")
    op.drop_index(op.f("ix_equipment_positions_equipment_id"), table_name="equipment_positions")
    op.drop_table("equipment_positions")

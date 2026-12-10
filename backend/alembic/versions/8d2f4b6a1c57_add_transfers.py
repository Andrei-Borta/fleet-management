"""add transfers between locations

Revision ID: 8d2f4b6a1c57
Revises: b2c3d4e5f6a7
"""

import sqlalchemy as sa
from alembic import op

revision = "8d2f4b6a1c57"
down_revision = "b2c3d4e5f6a7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    status = sa.Enum(
        "requested", "approved", "completed", "rejected", "cancelled", name="transfer_status"
    )
    op.create_table(
        "transfers",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("equipment_id", sa.Integer(), sa.ForeignKey("equipment.id"), nullable=False),
        sa.Column(
            "from_location_id", sa.Integer(), sa.ForeignKey("locations.id"), nullable=False
        ),
        sa.Column("to_location_id", sa.Integer(), sa.ForeignKey("locations.id"), nullable=False),
        sa.Column("transfer_date", sa.Date(), nullable=False),
        sa.Column("status", status, server_default="requested", nullable=False),
        sa.Column(
            "requested_by_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("requested_by_role", sa.String(30), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "from_location_id <> to_location_id", name="ck_transfers_different_locations"
        ),
    )
    op.create_index("ix_transfers_equipment_id", "transfers", ["equipment_id"])
    op.create_index("ix_transfers_from_location_id", "transfers", ["from_location_id"])
    op.create_index("ix_transfers_to_location_id", "transfers", ["to_location_id"])
    op.create_index("ix_transfers_requested_by_id", "transfers", ["requested_by_id"])


def downgrade() -> None:
    op.drop_index("ix_transfers_requested_by_id", table_name="transfers")
    op.drop_index("ix_transfers_to_location_id", table_name="transfers")
    op.drop_index("ix_transfers_from_location_id", table_name="transfers")
    op.drop_index("ix_transfers_equipment_id", table_name="transfers")
    op.drop_table("transfers")
    sa.Enum(name="transfer_status").drop(op.get_bind(), checkfirst=True)

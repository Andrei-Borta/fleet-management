"""add users for authentication

Revision ID: dc1301130001
Revises: 95a63eb7d880
"""

from alembic import op
import sqlalchemy as sa

revision = "dc1301130001"
down_revision = "95a63eb7d880"
branch_labels = None
depends_on = None


def upgrade() -> None:
    role = sa.Enum("site_manager", "fleet_manager", "mechanic", "operator", name="user_role")
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("full_name", sa.String(200), nullable=False),
        sa.Column("role", role, nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_users_email", table_name="users")
    op.drop_table("users")
    sa.Enum(name="user_role").drop(op.get_bind(), checkfirst=True)

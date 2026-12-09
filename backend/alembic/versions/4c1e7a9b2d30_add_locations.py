"""add locations and the current location of each machine

Revision ID: 4c1e7a9b2d30
Revises: 76ca9018667b
"""

import sqlalchemy as sa
from alembic import op

revision = "4c1e7a9b2d30"
down_revision = "76ca9018667b"
branch_labels = None
depends_on = None


def upgrade() -> None:
    kind = sa.Enum("depot", "site", name="location_kind")
    op.create_table(
        "locations",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("kind", kind, nullable=False),
        sa.Column(
            "site_id",
            sa.Integer(),
            sa.ForeignKey("sites.id", ondelete="CASCADE"),
            nullable=True,
            unique=True,
        ),
        sa.Column("address", sa.String(500), nullable=False),
        sa.Column("lat", sa.Numeric(9, 6), nullable=True),
        sa.Column("lng", sa.Numeric(9, 6), nullable=True),
        sa.CheckConstraint("(kind = 'site') = (site_id IS NOT NULL)", name="ck_locations_kind_site"),
        sa.CheckConstraint("lat BETWEEN -90 AND 90", name="ck_locations_lat"),
        sa.CheckConstraint("lng BETWEEN -180 AND 180", name="ck_locations_lng"),
    )
    # Every existing site gets its location; coordinates are set later on the site form.
    op.execute(
        "INSERT INTO locations (name, kind, site_id, address) "
        "SELECT name, 'site', id, address FROM sites"
    )
    op.add_column("equipment", sa.Column("location_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        "fk_equipment_location_id_locations",
        "equipment",
        "locations",
        ["location_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_index("ix_equipment_location_id", "equipment", ["location_id"])
    # An existing fleet needs somewhere to be: create the main depot (address and coordinates
    # are edited later through PATCH /locations/{id}) and place every machine there. An empty
    # database gets nothing, so seed.py adds its own depot.
    op.execute(
        "INSERT INTO locations (name, kind, address) "
        "SELECT 'Main depot', 'depot', 'Main depot' WHERE EXISTS (SELECT 1 FROM equipment)"
    )
    op.execute(
        "UPDATE equipment SET location_id = "
        "(SELECT id FROM locations WHERE kind = 'depot' ORDER BY id LIMIT 1) "
        "WHERE location_id IS NULL"
    )


def downgrade() -> None:
    op.drop_index("ix_equipment_location_id", table_name="equipment")
    op.drop_constraint("fk_equipment_location_id_locations", "equipment", type_="foreignkey")
    op.drop_column("equipment", "location_id")
    op.drop_table("locations")
    sa.Enum(name="location_kind").drop(op.get_bind(), checkfirst=True)

"""Places where machines are kept: the company depot or a construction site."""

from datetime import datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, Enum, ForeignKey, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base


class LocationKind(StrEnum):
    DEPOT = "depot"
    SITE = "site"


class Location(Base):
    __tablename__ = "locations"
    __table_args__ = (
        # A site location belongs to exactly one site; a depot belongs to none.
        CheckConstraint("(kind = 'site') = (site_id IS NOT NULL)", name="ck_locations_kind_site"),
        CheckConstraint("lat BETWEEN -90 AND 90", name="ck_locations_lat"),
        CheckConstraint("lng BETWEEN -180 AND 180", name="ck_locations_lng"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    kind: Mapped[LocationKind] = mapped_column(
        Enum(LocationKind, values_callable=lambda e: [v.value for v in e], name="location_kind")
    )
    site_id: Mapped[int | None] = mapped_column(
        ForeignKey("sites.id", ondelete="CASCADE"), unique=True
    )
    address: Mapped[str] = mapped_column(String(500))
    # Null until coordinates are known; the map shows only located places.
    lat: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    lng: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))


class EquipmentPosition(Base):
    __tablename__ = "equipment_positions"
    __table_args__ = (
        CheckConstraint("lat BETWEEN -90 AND 90", name="ck_equipment_positions_lat"),
        CheckConstraint("lng BETWEEN -180 AND 180", name="ck_equipment_positions_lng"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    equipment_id: Mapped[int] = mapped_column(
        ForeignKey("equipment.id", ondelete="CASCADE"), index=True
    )
    lat: Mapped[Decimal] = mapped_column(Numeric(9, 6))
    lng: Mapped[Decimal] = mapped_column(Numeric(9, 6))
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )

    equipment = relationship("Equipment")

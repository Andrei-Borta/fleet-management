"""Where machines are kept (the depot or a construction site) and transfers between places."""

from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import TYPE_CHECKING

from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base

if TYPE_CHECKING:
    from app.modules.equipment.models import Equipment
    from app.modules.users.models import User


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
    # The work area (a site) or yard (a depot) drawn on the maps: a closed ring of [lng, lat] pairs.
    boundary: Mapped[list[list[float]] | None] = mapped_column(JSON)


class TransferStatus(StrEnum):
    REQUESTED = "requested"
    APPROVED = "approved"
    COMPLETED = "completed"
    REJECTED = "rejected"
    CANCELLED = "cancelled"


class Transfer(Base):
    """Moving a machine from one location to another on a given day."""

    __tablename__ = "transfers"
    __table_args__ = (
        CheckConstraint(
            "from_location_id <> to_location_id", name="ck_transfers_different_locations"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    equipment_id: Mapped[int] = mapped_column(ForeignKey("equipment.id"), index=True)
    # Where the machine was when the transfer was requested.
    from_location_id: Mapped[int] = mapped_column(ForeignKey("locations.id"), index=True)
    to_location_id: Mapped[int] = mapped_column(ForeignKey("locations.id"), index=True)
    transfer_date: Mapped[date]
    status: Mapped[TransferStatus] = mapped_column(
        Enum(
            TransferStatus, values_callable=lambda e: [v.value for v in e], name="transfer_status"
        ),
        default=TransferStatus.REQUESTED,
        server_default=TransferStatus.REQUESTED.value,
    )
    # The account is kept for history; the role decides who is notified of the decision.
    requested_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    requested_by_role: Mapped[str] = mapped_column(String(30))
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    from_location: Mapped[Location] = relationship(foreign_keys=[from_location_id])
    to_location: Mapped[Location] = relationship(foreign_keys=[to_location_id])
    equipment: Mapped["Equipment"] = relationship()
    requested_by: Mapped["User | None"] = relationship()


class EquipmentPosition(Base):
    __tablename__ = "equipment_positions"
    __table_args__ = (
        CheckConstraint("lat BETWEEN -90 AND 90", name="ck_equipment_positions_lat"),
        CheckConstraint("lng BETWEEN -180 AND 180", name="ck_equipment_positions_lng"),
        # The maps ask for every machine's latest fix every few seconds, over a growing table.
        Index(
            "ix_equipment_positions_latest",
            "equipment_id",
            text("recorded_at DESC"),
            text("id DESC"),
        ),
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

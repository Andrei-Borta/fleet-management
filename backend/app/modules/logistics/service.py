"""Business logic for locations: the depots and the location of each site.

Every public function here MUST have pytest tests (see AGENTS.md).
"""

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import exists, or_, select
from sqlalchemy.orm import Session

from app.core.deps import Role
from app.core.errors import ConflictError, InvalidDataError, NotFoundError
from app.modules.equipment.models import Equipment, EquipmentStatus
from app.modules.logistics.models import (
    EquipmentPosition,
    Location,
    LocationKind,
    Transfer,
    TransferStatus,
)
from app.modules.logistics.schemas import (
    DepotCreate,
    DepotUpdate,
    LatestPositionRead,
    PositionCreate,
    TransferCreate,
)
from app.modules.notifications.service import notify
from app.modules.reservations.models import Reservation
from app.modules.reservations.service import find_conflicts
from app.modules.sites.models import Site
from app.modules.users.models import User

SITE_MANAGED = "Site locations are managed through their site"

# A machine that is broken or out of the fleet cannot be moved to work somewhere else.
UNMOVABLE_STATUSES = (EquipmentStatus.DEFECTIVE, EquipmentStatus.RETIRED)
OPEN_TRANSFER_STATUSES = (TransferStatus.REQUESTED, TransferStatus.APPROVED)


def list_locations(db: Session, kind: LocationKind | None = None) -> list[Location]:
    """Depots first, then site locations, each ordered by name."""
    query = select(Location).order_by(Location.kind, Location.name, Location.id)
    if kind is not None:
        query = query.where(Location.kind == kind)
    return list(db.scalars(query).all())


def get_location(db: Session, location_id: int) -> Location:
    location = db.get(Location, location_id)
    if location is None:
        raise NotFoundError("Location not found")
    return location


def default_depot(db: Session) -> Location | None:
    """The oldest depot: where new machines go and where the map shows unlocated sites."""
    return db.scalars(
        select(Location).where(Location.kind == LocationKind.DEPOT).order_by(Location.id).limit(1)
    ).first()


def has_equipment(db: Session, location_id: int) -> bool:
    return bool(db.scalar(select(exists().where(Equipment.location_id == location_id))))


def has_transfers(db: Session, location_id: int) -> bool:
    """Whether any transfer, past or open, starts or ends at the location."""
    return bool(
        db.scalar(
            select(
                exists().where(
                    or_(
                        Transfer.from_location_id == location_id,
                        Transfer.to_location_id == location_id,
                    )
                )
            )
        )
    )


def has_open_transfers(db: Session, location_id: int) -> bool:
    """Whether a requested or approved transfer starts or ends at the location."""
    return bool(
        db.scalar(
            select(
                exists().where(
                    or_(
                        Transfer.from_location_id == location_id,
                        Transfer.to_location_id == location_id,
                    ),
                    Transfer.status.in_(OPEN_TRANSFER_STATUSES),
                )
            )
        )
    )


def create_depot(db: Session, data: DepotCreate) -> Location:
    depot = Location(kind=LocationKind.DEPOT, **data.model_dump())
    db.add(depot)
    db.commit()
    db.refresh(depot)
    return depot


def _get_depot(db: Session, location_id: int) -> Location:
    location = get_location(db, location_id)
    if location.kind != LocationKind.DEPOT:
        raise ConflictError(SITE_MANAGED)
    return location


def update_depot(db: Session, location_id: int, data: DepotUpdate) -> Location:
    depot = _get_depot(db, location_id)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(depot, field, value)
    db.commit()
    db.refresh(depot)
    return depot


def delete_depot(db: Session, location_id: int) -> None:
    depot = _get_depot(db, location_id)
    if has_equipment(db, location_id):
        raise ConflictError("Cannot delete a depot that still holds machines; move them first")
    if has_transfers(db, location_id):
        raise ConflictError("Cannot delete a depot with transfer history")
    db.delete(depot)
    db.commit()


def site_location(db: Session, site_id: int) -> Location | None:
    return db.scalars(select(Location).where(Location.site_id == site_id)).first()


def sync_site_location(
    db: Session,
    site: Site,
    lat: Decimal | None = None,
    lng: Decimal | None = None,
) -> Location:
    """Create or update the location of a site from its name and address.

    Coordinates are only changed when given; moving them clears the drawn work area, which
    belonged to the old place. A new site location without coordinates keeps
    `lat`/`lng` null, so clients can tell "not set yet" from real coordinates; the fleet map
    places such a site at the main depot until they are set.
    Flushes but does not commit: the caller commits together with the site.
    """
    location = site.location
    if location is None:
        location = Location(kind=LocationKind.SITE)
        site.location = location
    location.name = site.name
    location.address = site.address
    if lat is not None and lng is not None:
        if location.lat is not None and (location.lat, location.lng) != (lat, lng):
            location.boundary = None
        location.lat, location.lng = lat, lng
    db.flush()
    return location


def record_position(db: Session, equipment_id: int, data: PositionCreate) -> EquipmentPosition:
    """Record a GPS fix for a machine (simulated telematics)."""
    if db.get(Equipment, equipment_id) is None:
        raise NotFoundError("Equipment not found")
    position = EquipmentPosition(equipment_id=equipment_id, **data.model_dump())
    db.add(position)
    db.commit()
    db.refresh(position)
    return position


# A tracker that has not reported for this long is shown as offline at its last position.
OFFLINE_AFTER = timedelta(minutes=5)


def list_latest_positions(
    db: Session,
    *,
    location_id: int | None = None,
    equipment_id: int | None = None,
    now: datetime | None = None,
) -> list[LatestPositionRead]:
    """One row per working machine with its latest recorded position, optionally at one location
    or for one machine.

    Retired machines are left out. ``is_offline`` marks fixes older than ``OFFLINE_AFTER``.
    """
    now = now or datetime.now(UTC)
    latest_id = (
        select(EquipmentPosition.id)
        .where(EquipmentPosition.equipment_id == Equipment.id)
        .order_by(EquipmentPosition.recorded_at.desc(), EquipmentPosition.id.desc())
        .limit(1)
        .correlate(Equipment)
        .scalar_subquery()
    )
    query = (
        select(Equipment, EquipmentPosition)
        .join(EquipmentPosition, EquipmentPosition.id == latest_id)
        .where(Equipment.status != EquipmentStatus.RETIRED)
        .order_by(Equipment.id)
    )
    if location_id is not None:
        query = query.where(Equipment.location_id == location_id)
    if equipment_id is not None:
        query = query.where(Equipment.id == equipment_id)
    rows = db.execute(query).all()
    return [
        LatestPositionRead(
            equipment_id=equipment.id,
            equipment_name=equipment.name,
            equipment_status=equipment.status,
            equipment_type=equipment.type,
            location=equipment.location,
            location_id=equipment.location_id,
            lat=position.lat,
            lng=position.lng,
            recorded_at=position.recorded_at,
            is_offline=now - position.recorded_at > OFFLINE_AFTER,
        )
        for equipment, position in rows
    ]


# Transfers ---------------------------------------------------------------------------------


def list_transfers(
    db: Session,
    status: TransferStatus | None = None,
    equipment_id: int | None = None,
) -> list[Transfer]:
    """Transfers ordered by date, most recent first."""
    query = select(Transfer).order_by(Transfer.transfer_date.desc(), Transfer.id.desc())
    if status is not None:
        query = query.where(Transfer.status == status)
    if equipment_id is not None:
        query = query.where(Transfer.equipment_id == equipment_id)
    return list(db.scalars(query).all())


def get_transfer(db: Session, transfer_id: int, *, for_update: bool = False) -> Transfer:
    transfer = db.get(Transfer, transfer_id, with_for_update=for_update)
    if transfer is None:
        raise NotFoundError("Transfer not found")
    return transfer


def _describe(transfer: Transfer) -> str:
    return (
        f"{transfer.equipment.name}: {transfer.from_location.name} → "
        f"{transfer.to_location.name} on {transfer.transfer_date:%d %b %Y}."
    )


def _ensure_movable(db: Session, equipment: Equipment, to_location: Location, day: date) -> None:
    """Refuse an archived destination, or a machine that is broken, retired or booked at
    another site on the day.

    A booking at the destination site is fine: the machine is moving there for it.
    """
    if to_location.site_id is not None and db.get(Site, to_location.site_id).archived:
        raise ConflictError("Destination site is archived")
    if equipment.status in UNMOVABLE_STATUSES:
        raise ConflictError(f"Equipment is {equipment.status.value} and cannot be transferred")
    for conflict in find_conflicts(db, equipment.id, day, day):
        if conflict.kind != "reservation":
            continue
        booking = db.get(Reservation, conflict.id)
        if booking.site_id != to_location.site_id:
            site = db.get(Site, booking.site_id)
            raise ConflictError(f"Equipment is booked at {site.name} on {day:%d %b %Y}")


def create_transfer(db: Session, data: TransferCreate, user: User) -> Transfer:
    """Request moving a machine from its current location; the fleet manager decides."""
    # Locked so that two requests for the same machine are checked one after the other.
    equipment = db.get(Equipment, data.equipment_id, with_for_update=True)
    if equipment is None:
        raise NotFoundError("Equipment not found")
    to_location = get_location(db, data.to_location_id)
    if data.transfer_date < date.today():
        raise InvalidDataError("transfer_date must not be in the past")
    if equipment.location_id is None:
        raise ConflictError("Equipment has no current location; set it before a transfer")
    if equipment.location_id == to_location.id:
        raise ConflictError("Equipment is already at this location")
    if db.scalar(
        select(
            exists().where(
                Transfer.equipment_id == equipment.id,
                Transfer.status.in_(OPEN_TRANSFER_STATUSES),
            )
        )
    ):
        raise ConflictError("Equipment already has an open transfer")
    _ensure_movable(db, equipment, to_location, data.transfer_date)

    transfer = Transfer(
        equipment_id=equipment.id,
        from_location_id=equipment.location_id,
        to_location_id=to_location.id,
        transfer_date=data.transfer_date,
        requested_by_id=user.id,
        requested_by_role=user.role.value,
        note=data.note,
    )
    db.add(transfer)
    db.flush()
    db.refresh(transfer)
    notify(
        db,
        Role.FLEET_MANAGER,
        "Transfer requested",
        _describe(transfer),
        f"/equipment/{equipment.id}",
    )
    db.commit()
    db.refresh(transfer)
    return transfer


def _require_status(transfer: Transfer, allowed: tuple[TransferStatus, ...], action: str) -> None:
    if transfer.status not in allowed:
        names = " or ".join(status.value for status in allowed)
        raise ConflictError(f"Only {names} transfers can be {action}")


def _notify_requester(db: Session, transfer: Transfer, decision: str) -> None:
    notify(
        db,
        Role(transfer.requested_by_role),
        f"Transfer {decision}",
        _describe(transfer),
        f"/equipment/{transfer.equipment_id}",
    )


def approve_transfer(db: Session, transfer_id: int) -> Transfer:
    """Approve a request, re-checking the machine as the fleet may have changed since."""
    transfer = get_transfer(db, transfer_id, for_update=True)
    _require_status(transfer, (TransferStatus.REQUESTED,), "approved")
    if transfer.transfer_date < date.today():
        raise ConflictError("The transfer date has passed; request a new transfer")
    equipment = db.get(Equipment, transfer.equipment_id, with_for_update=True)
    if equipment.location_id != transfer.from_location_id:
        raise ConflictError("Equipment has moved since the transfer was requested")
    _ensure_movable(db, equipment, transfer.to_location, transfer.transfer_date)
    transfer.status = TransferStatus.APPROVED
    _notify_requester(db, transfer, "approved")
    db.commit()
    db.refresh(transfer)
    return transfer


def reject_transfer(db: Session, transfer_id: int) -> Transfer:
    transfer = get_transfer(db, transfer_id, for_update=True)
    _require_status(transfer, (TransferStatus.REQUESTED,), "rejected")
    transfer.status = TransferStatus.REJECTED
    _notify_requester(db, transfer, "rejected")
    db.commit()
    db.refresh(transfer)
    return transfer


def complete_transfer(db: Session, transfer_id: int, now: datetime | None = None) -> Transfer:
    """The machine has arrived: it is now at the destination."""
    transfer = get_transfer(db, transfer_id, for_update=True)
    _require_status(transfer, (TransferStatus.APPROVED,), "completed")
    equipment = db.get(Equipment, transfer.equipment_id, with_for_update=True)
    equipment.location_id = transfer.to_location_id
    transfer.status = TransferStatus.COMPLETED
    transfer.completed_at = now or datetime.now(UTC)
    db.commit()
    db.refresh(transfer)
    return transfer


def cancel_transfer(db: Session, transfer_id: int) -> Transfer:
    transfer = get_transfer(db, transfer_id, for_update=True)
    _require_status(transfer, OPEN_TRANSFER_STATUSES, "cancelled")
    transfer.status = TransferStatus.CANCELLED
    db.commit()
    db.refresh(transfer)
    return transfer

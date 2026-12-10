"""Business logic for locations: the depots and the location of each site.

Every public function here MUST have pytest tests (see AGENTS.md).
"""

from decimal import Decimal

from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError
from app.modules.equipment.models import Equipment
from app.modules.logistics.models import EquipmentPosition, Location, LocationKind
from app.modules.logistics.schemas import (
    DepotCreate,
    DepotUpdate,
    LatestPositionRead,
    PositionCreate,
)
from app.modules.sites.models import Site

SITE_MANAGED = "Site locations are managed through their site"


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

    Coordinates are only changed when given. A new site location without coordinates keeps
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


def list_latest_positions(db: Session) -> list[LatestPositionRead]:
    """One row per machine with its latest recorded position."""
    latest_id = (
        select(EquipmentPosition.id)
        .where(EquipmentPosition.equipment_id == Equipment.id)
        .order_by(EquipmentPosition.recorded_at.desc(), EquipmentPosition.id.desc())
        .limit(1)
        .correlate(Equipment)
        .scalar_subquery()
    )
    rows = db.execute(
        select(Equipment, EquipmentPosition)
        .join(EquipmentPosition, EquipmentPosition.id == latest_id)
        .order_by(Equipment.id)
    ).all()
    return [
        LatestPositionRead(
            equipment_id=equipment.id,
            equipment_name=equipment.name,
            equipment_status=equipment.status,
            location=equipment.location,
            lat=position.lat,
            lng=position.lng,
            recorded_at=position.recorded_at,
        )
        for equipment, position in rows
    ]

"""Business logic for the equipment module.

Every public function here MUST have pytest tests (see AGENTS.md).
"""

from datetime import date

from sqlalchemy import exists, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, InvalidDataError, NotFoundError
from app.modules.equipment.models import Equipment, EquipmentStatus
from app.modules.equipment.schemas import EquipmentCreate, EquipmentUpdate
from app.modules.logistics.service import default_depot, get_location
from app.modules.maintenance.models import InterventionStatus, ServiceIntervention
from app.modules.maintenance.rules import is_service_due
from app.modules.reservations.models import Reservation, ReservationStatus
from app.modules.reservations.service import (
    BLOCKED_STATUSES,
    has_upcoming_approved_reservation,
)

# Set by the maintenance logic; only that logic may make such equipment available again.
MAINTENANCE_STATUSES = (EquipmentStatus.DEFECTIVE, EquipmentStatus.IN_SERVICE)

UNIQUE_VIOLATION = "23505"
FOREIGN_KEY_VIOLATION = "23503"


def _sqlstate(exc: IntegrityError) -> str | None:
    return getattr(exc.orig, "sqlstate", None)


def list_equipment(
    db: Session,
    equipment_type: str | None = None,
    status: EquipmentStatus | None = None,
    available_from: date | None = None,
    available_to: date | None = None,
    location_id: int | None = None,
) -> list[Equipment]:
    """List equipment, optionally filtered by type, status, location and a free period."""
    if (available_from is None) != (available_to is None):
        raise InvalidDataError("available_from and available_to must be given together")
    if available_from is not None and available_to is not None and available_to < available_from:
        raise InvalidDataError("available_to must not be before available_from")

    query = select(Equipment).order_by(Equipment.id)
    if equipment_type is not None:
        query = query.where(Equipment.type == equipment_type)
    if status is not None:
        query = query.where(Equipment.status == status)
    if location_id is not None:
        query = query.where(Equipment.location_id == location_id)

    if available_from is not None and available_to is not None:
        reservation_conflict = select(Reservation.id).where(
            Reservation.equipment_id == Equipment.id,
            Reservation.status == ReservationStatus.APPROVED,
            Reservation.start_date <= available_to,
            Reservation.end_date >= available_from,
        )
        maintenance_conflict = select(ServiceIntervention.id).where(
            ServiceIntervention.equipment_id == Equipment.id,
            ServiceIntervention.status != InterventionStatus.DONE,
            ServiceIntervention.scheduled_date <= available_to,
            or_(
                ServiceIntervention.status == InterventionStatus.IN_PROGRESS,
                ServiceIntervention.scheduled_date >= available_from,
            ),
        )
        query = query.where(
            Equipment.status.not_in(BLOCKED_STATUSES),
            ~exists(reservation_conflict),
            ~exists(maintenance_conflict),
        )
        items = list(db.scalars(query).all())
        return [item for item in items if not is_service_due(item, available_from)]

    return list(db.scalars(query).all())


def get_equipment(db: Session, equipment_id: int, *, for_update: bool = False) -> Equipment:
    equipment = db.get(Equipment, equipment_id, with_for_update=for_update)
    if equipment is None:
        raise NotFoundError("Equipment not found")
    return equipment


def create_equipment(db: Session, data: EquipmentCreate) -> Equipment:
    equipment = Equipment(**data.model_dump())
    if equipment.location_id is None:
        depot = default_depot(db)
        equipment.location_id = depot.id if depot else None
    else:
        get_location(db, equipment.location_id)
    db.add(equipment)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if _sqlstate(exc) == UNIQUE_VIOLATION:
            raise ConflictError("Serial number is already in use") from exc
        raise
    db.refresh(equipment)
    return equipment


def update_equipment(db: Session, equipment_id: int, data: EquipmentUpdate) -> Equipment:
    # Locked so that a reservation cannot be checked against the status being replaced.
    equipment = get_equipment(db, equipment_id, for_update=True)
    changes = data.model_dump(exclude_unset=True)
    if (
        changes.get("status") == EquipmentStatus.AVAILABLE
        and equipment.status in MAINTENANCE_STATUSES
    ):
        raise ConflictError(
            f"Equipment is {equipment.status.value} and becomes available through maintenance"
        )
    if (
        changes.get("status") == EquipmentStatus.RETIRED
        and equipment.status != EquipmentStatus.RETIRED
        and has_upcoming_approved_reservation(db, equipment_id, date.today())
    ):
        raise ConflictError("Cannot retire equipment with approved reservations until they end")
    if "location_id" in changes:
        get_location(db, changes["location_id"])
    for field, value in changes.items():
        setattr(equipment, field, value)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if _sqlstate(exc) == UNIQUE_VIOLATION:
            raise ConflictError("Serial number is already in use") from exc
        raise
    db.refresh(equipment)
    return equipment


def delete_equipment(db: Session, equipment_id: int) -> None:
    equipment = get_equipment(db, equipment_id)
    db.delete(equipment)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if _sqlstate(exc) == FOREIGN_KEY_VIOLATION:
            raise ConflictError(
                "Cannot delete equipment with reservations, transfers, defects or service history"
            ) from exc
        raise

"""Service coverage for transfers between locations."""

from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import Role
from app.core.errors import ConflictError, InvalidDataError, NotFoundError
from app.modules.equipment.models import Equipment, EquipmentStatus
from app.modules.logistics import service
from app.modules.logistics.models import Location, Transfer, TransferStatus
from app.modules.logistics.schemas import TransferCreate
from app.modules.maintenance.models import (
    InterventionKind,
    InterventionStatus,
    ServiceIntervention,
)
from app.modules.notifications.models import Notification
from app.modules.reservations.models import Reservation, ReservationStatus
from app.modules.sites import service as sites_service
from app.modules.sites.models import Site
from app.modules.users.models import User
from tests.modules.test_locations_service import make_depot, make_equipment, make_site

DAY = date.today() + timedelta(days=30)


def make_user(db: Session, role: Role = Role.SITE_MANAGER) -> User:
    user = User(
        email=f"{uuid4().hex}@example.test",
        full_name="Transfer Requester",
        role=role,
        password_hash="unused",
    )
    db.add(user)
    db.flush()
    return user


def site_location(db: Session, name: str = "Site") -> Location:
    return service.sync_site_location(db, make_site(db, name))


def book(
    db: Session,
    equipment: Equipment,
    location: Location,
    start: date = DAY,
    end: date = DAY,
    status: ReservationStatus = ReservationStatus.APPROVED,
) -> Reservation:
    reservation = Reservation(
        equipment_id=equipment.id,
        site_id=location.site_id,
        start_date=start,
        end_date=end,
        status=status,
        requested_by_role="site_manager",
    )
    db.add(reservation)
    db.flush()
    return reservation


def request(
    equipment: Equipment, to: Location, day: date = DAY, note: str | None = None
) -> TransferCreate:
    return TransferCreate(
        equipment_id=equipment.id, to_location_id=to.id, transfer_date=day, note=note
    )


@pytest.fixture
def depot(db: Session) -> Location:
    return make_depot(db, "Transfer depot")


@pytest.fixture
def destination(db: Session) -> Location:
    return site_location(db, "Destination site")


@pytest.fixture
def machine(db: Session, depot: Location) -> Equipment:
    return make_equipment(db, depot)


@pytest.fixture
def requester(db: Session) -> User:
    return make_user(db)


@pytest.fixture
def requested(db: Session, machine: Equipment, destination: Location, requester: User) -> Transfer:
    return service.create_transfer(db, request(machine, destination), requester)


def notifications(db: Session, role: Role, title: str) -> list[Notification]:
    return list(
        db.scalars(
            select(Notification).where(Notification.role == role, Notification.title == title)
        ).all()
    )


# Creating ----------------------------------------------------------------------------------


def test_create_transfer_starts_from_the_current_location(
    db: Session, machine: Equipment, depot: Location, destination: Location, requester: User
) -> None:
    transfer = service.create_transfer(
        db, request(machine, destination, note="Crane job"), requester
    )

    assert transfer.status == TransferStatus.REQUESTED
    assert transfer.from_location_id == depot.id
    assert transfer.to_location_id == destination.id
    assert transfer.transfer_date == DAY
    assert transfer.requested_by_id == requester.id
    assert transfer.requested_by_role == "site_manager"
    assert transfer.note == "Crane job"
    assert transfer.created_at is not None
    assert transfer.completed_at is None
    # The machine only moves when the transfer is completed.
    assert machine.location_id == depot.id


def test_create_transfer_notifies_the_fleet_manager(db: Session, requested: Transfer) -> None:
    [notification] = notifications(db, Role.FLEET_MANAGER, "Transfer requested")

    assert notification.body == (f"Loader: Transfer depot → Destination site on {DAY:%d %b %Y}.")
    assert notification.link == f"/equipment/{requested.equipment_id}"


def test_create_transfer_accepts_a_booking_at_the_destination(
    db: Session, machine: Equipment, destination: Location, requester: User
) -> None:
    book(db, machine, destination)

    transfer = service.create_transfer(db, request(machine, destination), requester)

    assert transfer.status == TransferStatus.REQUESTED


@pytest.mark.parametrize(
    "status", [ReservationStatus.PENDING, ReservationStatus.REJECTED, ReservationStatus.CANCELLED]
)
def test_create_transfer_ignores_bookings_that_are_not_approved(
    db: Session, machine: Equipment, destination: Location, requester: User, status
) -> None:
    book(db, machine, site_location(db, "Elsewhere"), status=status)

    assert service.create_transfer(db, request(machine, destination), requester).id is not None


def test_create_transfer_ignores_maintenance_on_the_day(
    db: Session, machine: Equipment, destination: Location, requester: User
) -> None:
    db.add(
        ServiceIntervention(
            equipment_id=machine.id,
            description="Revision",
            kind=InterventionKind.REVISION,
            scheduled_date=DAY,
            status=InterventionStatus.PLANNED,
        )
    )
    db.flush()

    assert service.create_transfer(db, request(machine, destination), requester).id is not None


def test_create_transfer_ignores_bookings_on_other_days(
    db: Session, machine: Equipment, destination: Location, requester: User
) -> None:
    elsewhere = site_location(db, "Elsewhere")
    book(db, machine, elsewhere, DAY - timedelta(days=5), DAY - timedelta(days=1))
    book(db, machine, elsewhere, DAY + timedelta(days=1), DAY + timedelta(days=5))

    assert service.create_transfer(db, request(machine, destination), requester).id is not None


def test_create_transfer_refuses_a_machine_booked_at_another_site(
    db: Session, machine: Equipment, destination: Location, requester: User
) -> None:
    book(
        db,
        machine,
        site_location(db, "Busy site"),
        DAY - timedelta(days=2),
        DAY + timedelta(days=2),
    )

    with pytest.raises(ConflictError, match=f"booked at Busy site on {DAY:%d %b %Y}"):
        service.create_transfer(db, request(machine, destination), requester)


def test_create_transfer_to_a_depot_refuses_any_booking_that_day(
    db: Session, depot: Location, requester: User
) -> None:
    site = site_location(db, "Working site")
    machine = make_equipment(db, site)
    book(db, machine, site)

    with pytest.raises(ConflictError, match="booked at Working site"):
        service.create_transfer(db, request(machine, depot), requester)


@pytest.mark.parametrize("status", [EquipmentStatus.DEFECTIVE, EquipmentStatus.RETIRED])
def test_create_transfer_refuses_broken_or_retired_machines(
    db: Session, machine: Equipment, destination: Location, requester: User, status
) -> None:
    machine.status = status
    db.flush()

    with pytest.raises(ConflictError, match=f"is {status.value} and cannot be transferred"):
        service.create_transfer(db, request(machine, destination), requester)


@pytest.mark.parametrize("status", [EquipmentStatus.RESERVED, EquipmentStatus.IN_SERVICE])
def test_create_transfer_accepts_other_statuses(
    db: Session, machine: Equipment, destination: Location, requester: User, status
) -> None:
    machine.status = status
    db.flush()

    assert service.create_transfer(db, request(machine, destination), requester).id is not None


def test_create_transfer_refuses_the_current_location(
    db: Session, machine: Equipment, depot: Location, requester: User
) -> None:
    with pytest.raises(ConflictError, match="already at this location"):
        service.create_transfer(db, request(machine, depot), requester)


def test_create_transfer_refuses_a_machine_without_location(
    db: Session, destination: Location, requester: User
) -> None:
    machine = make_equipment(db)

    with pytest.raises(ConflictError, match="no current location"):
        service.create_transfer(db, request(machine, destination), requester)


@pytest.mark.parametrize("status", [TransferStatus.REQUESTED, TransferStatus.APPROVED])
def test_create_transfer_refuses_a_second_open_transfer(
    db: Session, requested: Transfer, requester: User, status: TransferStatus
) -> None:
    requested.status = status
    db.flush()

    with pytest.raises(ConflictError, match="already has an open transfer"):
        service.create_transfer(
            db, request(requested.equipment, site_location(db, "Other")), requester
        )


@pytest.mark.parametrize("status", [TransferStatus.REJECTED, TransferStatus.CANCELLED])
def test_create_transfer_allows_a_new_one_after_a_closed_one(
    db: Session, requested: Transfer, requester: User, status: TransferStatus
) -> None:
    requested.status = status
    db.flush()

    transfer = service.create_transfer(
        db, request(requested.equipment, site_location(db, "Other")), requester
    )

    assert transfer.id != requested.id


def test_create_transfer_today_is_allowed(
    db: Session, machine: Equipment, destination: Location, requester: User
) -> None:
    transfer = service.create_transfer(db, request(machine, destination, date.today()), requester)

    assert transfer.transfer_date == date.today()


def test_create_transfer_refuses_a_past_date(
    db: Session, machine: Equipment, destination: Location, requester: User
) -> None:
    yesterday = date.today() - timedelta(days=1)

    with pytest.raises(InvalidDataError, match="must not be in the past"):
        service.create_transfer(db, request(machine, destination, yesterday), requester)


def test_create_transfer_rejects_unknown_equipment(
    db: Session, destination: Location, requester: User
) -> None:
    data = TransferCreate(equipment_id=99999999, to_location_id=destination.id, transfer_date=DAY)

    with pytest.raises(NotFoundError, match="Equipment not found"):
        service.create_transfer(db, data, requester)


def test_create_transfer_rejects_unknown_destination(
    db: Session, machine: Equipment, requester: User
) -> None:
    data = TransferCreate(equipment_id=machine.id, to_location_id=99999999, transfer_date=DAY)

    with pytest.raises(NotFoundError, match="Location not found"):
        service.create_transfer(db, data, requester)


def test_transfer_note_is_limited() -> None:
    with pytest.raises(ValidationError):
        TransferCreate(equipment_id=1, to_location_id=2, transfer_date=DAY, note="x" * 1001)


# Listing -----------------------------------------------------------------------------------


def test_list_transfers_newest_date_first_with_filters(
    db: Session, depot: Location, requester: User
) -> None:
    first, second = make_equipment(db, depot), make_equipment(db, depot)
    later = service.create_transfer(
        db, request(first, site_location(db, "A"), DAY + timedelta(days=3)), requester
    )
    sooner = service.create_transfer(db, request(second, site_location(db, "B")), requester)
    service.approve_transfer(db, sooner.id)

    ids = [item.id for item in service.list_transfers(db)]
    assert ids.index(later.id) < ids.index(sooner.id)
    assert [item.id for item in service.list_transfers(db, equipment_id=first.id)] == [later.id]
    approved = service.list_transfers(db, status=TransferStatus.APPROVED)
    assert sooner.id in [item.id for item in approved]
    assert later.id not in [item.id for item in approved]


def test_get_transfer(db: Session, requested: Transfer) -> None:
    assert service.get_transfer(db, requested.id) is requested


# Deciding ----------------------------------------------------------------------------------


def test_approve_transfer_notifies_the_requester_role(db: Session, requested: Transfer) -> None:
    approved = service.approve_transfer(db, requested.id)

    assert approved.status == TransferStatus.APPROVED
    [notification] = notifications(db, Role.SITE_MANAGER, "Transfer approved")
    assert notification.link == f"/equipment/{requested.equipment_id}"


def test_approve_transfer_notifies_a_fleet_manager_requester(
    db: Session, machine: Equipment, destination: Location
) -> None:
    transfer = service.create_transfer(
        db, request(machine, destination), make_user(db, Role.FLEET_MANAGER)
    )

    service.approve_transfer(db, transfer.id)

    assert len(notifications(db, Role.FLEET_MANAGER, "Transfer approved")) == 1


def test_approve_transfer_refuses_a_machine_that_broke_since(
    db: Session, requested: Transfer
) -> None:
    requested.equipment.status = EquipmentStatus.DEFECTIVE
    db.flush()

    with pytest.raises(ConflictError, match="defective"):
        service.approve_transfer(db, requested.id)
    assert service.get_transfer(db, requested.id).status == TransferStatus.REQUESTED


def test_approve_transfer_refuses_a_booking_made_since(db: Session, requested: Transfer) -> None:
    book(db, requested.equipment, site_location(db, "Other site"))

    with pytest.raises(ConflictError, match="booked at Other site"):
        service.approve_transfer(db, requested.id)


def test_approve_transfer_refuses_a_machine_that_moved_since(
    db: Session, requested: Transfer
) -> None:
    requested.equipment.location_id = make_depot(db, "Another depot").id
    db.flush()

    with pytest.raises(ConflictError, match="moved since the transfer was requested"):
        service.approve_transfer(db, requested.id)


def test_approve_transfer_refuses_a_date_that_has_passed(db: Session, requested: Transfer) -> None:
    requested.transfer_date = date.today() - timedelta(days=1)
    db.flush()

    with pytest.raises(ConflictError, match="transfer date has passed"):
        service.approve_transfer(db, requested.id)
    assert service.get_transfer(db, requested.id).status == TransferStatus.REQUESTED


def test_reject_transfer_notifies_the_requester_role(db: Session, requested: Transfer) -> None:
    rejected = service.reject_transfer(db, requested.id)

    assert rejected.status == TransferStatus.REJECTED
    assert len(notifications(db, Role.SITE_MANAGER, "Transfer rejected")) == 1


@pytest.mark.parametrize(
    "status",
    [
        TransferStatus.APPROVED,
        TransferStatus.COMPLETED,
        TransferStatus.REJECTED,
        TransferStatus.CANCELLED,
    ],
)
@pytest.mark.parametrize(
    ("action", "verb"),
    [(service.approve_transfer, "approved"), (service.reject_transfer, "rejected")],
)
def test_only_requested_transfers_can_be_decided(
    db: Session,
    requested: Transfer,
    status: TransferStatus,
    action: Callable[[Session, int], Transfer],
    verb: str,
) -> None:
    requested.status = status
    db.flush()

    with pytest.raises(ConflictError, match=f"Only requested transfers can be {verb}"):
        action(db, requested.id)


# Completing and cancelling -----------------------------------------------------------------


def test_complete_transfer_moves_the_machine(
    db: Session, requested: Transfer, destination: Location
) -> None:
    service.approve_transfer(db, requested.id)
    arrived = datetime(2026, 12, 20, 9, 30, tzinfo=UTC)

    completed = service.complete_transfer(db, requested.id, now=arrived)

    assert completed.status == TransferStatus.COMPLETED
    assert completed.completed_at == arrived
    assert db.get(Equipment, requested.equipment_id).location_id == destination.id


def test_complete_transfer_records_the_current_time(db: Session, requested: Transfer) -> None:
    service.approve_transfer(db, requested.id)
    before = datetime.now(UTC)

    completed = service.complete_transfer(db, requested.id)

    assert completed.completed_at >= before


@pytest.mark.parametrize(
    "status",
    [
        TransferStatus.REQUESTED,
        TransferStatus.COMPLETED,
        TransferStatus.REJECTED,
        TransferStatus.CANCELLED,
    ],
)
def test_only_approved_transfers_can_be_completed(
    db: Session, requested: Transfer, status: TransferStatus
) -> None:
    requested.status = status
    db.flush()

    with pytest.raises(ConflictError, match="Only approved transfers can be completed"):
        service.complete_transfer(db, requested.id)


@pytest.mark.parametrize("status", [TransferStatus.REQUESTED, TransferStatus.APPROVED])
def test_cancel_transfer_keeps_the_machine_where_it_is(
    db: Session, requested: Transfer, depot: Location, status: TransferStatus
) -> None:
    requested.status = status
    db.flush()

    cancelled = service.cancel_transfer(db, requested.id)

    assert cancelled.status == TransferStatus.CANCELLED
    assert db.get(Equipment, requested.equipment_id).location_id == depot.id


@pytest.mark.parametrize(
    "status", [TransferStatus.COMPLETED, TransferStatus.REJECTED, TransferStatus.CANCELLED]
)
def test_closed_transfers_cannot_be_cancelled(
    db: Session, requested: Transfer, status: TransferStatus
) -> None:
    requested.status = status
    db.flush()

    with pytest.raises(
        ConflictError, match="Only requested or approved transfers can be cancelled"
    ):
        service.cancel_transfer(db, requested.id)


@pytest.mark.parametrize(
    "action",
    [
        service.get_transfer,
        service.approve_transfer,
        service.reject_transfer,
        service.complete_transfer,
        service.cancel_transfer,
    ],
)
def test_actions_reject_unknown_transfer(
    db: Session, action: Callable[[Session, int], Transfer]
) -> None:
    with pytest.raises(NotFoundError, match="Transfer not found"):
        action(db, 99999999)


# Archived sites ------------------------------------------------------------------------------


def archive(db: Session, location: Location) -> None:
    db.get(Site, location.site_id).archived = True
    db.flush()


def test_create_transfer_refuses_an_archived_destination(
    db: Session, machine: Equipment, destination: Location, requester: User
) -> None:
    archive(db, destination)

    with pytest.raises(ConflictError, match="Destination site is archived"):
        service.create_transfer(db, request(machine, destination), requester)


def test_approve_transfer_refuses_a_destination_archived_since(
    db: Session, requested: Transfer, destination: Location
) -> None:
    archive(db, destination)

    with pytest.raises(ConflictError, match="Destination site is archived"):
        service.approve_transfer(db, requested.id)


def test_transfer_from_an_archived_site_to_the_depot_is_allowed(
    db: Session, depot: Location, destination: Location, requester: User
) -> None:
    machine = make_equipment(db, destination)
    archive(db, destination)

    transfer = service.create_transfer(db, request(machine, depot), requester)

    assert transfer.to_location_id == depot.id


@pytest.mark.parametrize(
    ("finish", "is_open"),
    [
        (None, True),
        (service.approve_transfer, True),
        (service.reject_transfer, False),
        (service.cancel_transfer, False),
    ],
)
def test_has_open_transfers_counts_requested_and_approved_at_both_ends(
    db: Session,
    requested: Transfer,
    depot: Location,
    destination: Location,
    finish: Callable[[Session, int], Transfer] | None,
    is_open: bool,
) -> None:
    if finish is not None:
        finish(db, requested.id)

    assert service.has_open_transfers(db, depot.id) is is_open
    assert service.has_open_transfers(db, destination.id) is is_open
    assert service.has_open_transfers(db, make_depot(db, "Unused").id) is False


def test_archive_site_waits_for_its_open_transfers(
    db: Session, requested: Transfer, destination: Location
) -> None:
    with pytest.raises(ConflictError, match="requested or approved transfers"):
        sites_service.archive_site(db, destination.site_id)

    service.cancel_transfer(db, requested.id)
    assert sites_service.archive_site(db, destination.site_id).archived is True


# Locations with transfer history -------------------------------------------------------------


def test_has_transfers_counts_both_ends(
    db: Session, requested: Transfer, depot: Location, destination: Location
) -> None:
    assert service.has_transfers(db, depot.id) is True
    assert service.has_transfers(db, destination.id) is True
    assert service.has_transfers(db, make_depot(db, "Unused").id) is False


def test_delete_depot_refuses_one_with_transfer_history(
    db: Session, requested: Transfer, depot: Location
) -> None:
    db.get(Equipment, requested.equipment_id).location_id = make_depot(db, "Elsewhere").id
    db.flush()

    with pytest.raises(ConflictError, match="transfer history"):
        service.delete_depot(db, depot.id)


def test_transfer_outlives_the_requester_account(db: Session, requested: Transfer) -> None:
    db.delete(requested.requested_by)
    db.flush()
    db.expire(requested)

    assert requested.requested_by_id is None
    assert requested.requested_by_role == "site_manager"
    service.reject_transfer(db, requested.id)
    assert len(notifications(db, Role.SITE_MANAGER, "Transfer rejected")) == 1

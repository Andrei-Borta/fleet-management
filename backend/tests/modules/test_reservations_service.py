from datetime import UTC, date, datetime
from uuid import uuid4

import pytest
from sqlalchemy.orm import Session

from app.core.deps import Role
from app.core.errors import ConflictError, InvalidDataError, NotFoundError
from app.modules.equipment.models import Equipment, EquipmentStatus
from app.modules.maintenance.models import (
    InterventionKind,
    InterventionStatus,
    ServiceIntervention,
)
from app.modules.reservations.models import Reservation, ReservationStatus
from app.modules.reservations.schemas import ReservationCreate
from app.modules.reservations.service import (
    ReservationConflictError,
    approve_reservation,
    cancel_reservation,
    create_reservation,
    ensure_reservable,
    find_alternatives,
    find_conflicts,
    has_approved_outside_site_dates,
    has_upcoming_approved_reservation,
    list_reservations,
    periods_overlap,
    reject_reservation,
)
from app.modules.sites.models import Site

D = date
BOOKED_START = D(2026, 11, 10)
BOOKED_END = D(2026, 11, 20)


def make_equipment(
    db: Session,
    type_: str = "excavator",
    hourly_cost: int = 50,
    status: EquipmentStatus = EquipmentStatus.AVAILABLE,
) -> Equipment:
    equipment = Equipment(
        name="Machine",
        type=type_,
        serial_no=uuid4().hex,
        hourly_cost=hourly_cost,
        status=status,
    )
    db.add(equipment)
    db.flush()
    return equipment


def make_site(db: Session) -> Site:
    site = Site(
        name="North",
        address="Main Street",
        budget=10000,
        start_date=D(2026, 11, 1),
        end_date=D(2026, 12, 31),
    )
    db.add(site)
    db.flush()
    return site


def make_reservation(
    db: Session,
    equipment: Equipment,
    start: date = BOOKED_START,
    end: date = BOOKED_END,
    status: ReservationStatus = ReservationStatus.APPROVED,
) -> Reservation:
    reservation = Reservation(
        equipment_id=equipment.id,
        site_id=make_site(db).id,
        start_date=start,
        end_date=end,
        status=status,
        requested_by_role="site_manager",
    )
    db.add(reservation)
    db.flush()
    return reservation


def make_intervention(
    db: Session,
    equipment: Equipment,
    scheduled: date = BOOKED_START,
    status: InterventionStatus = InterventionStatus.PLANNED,
) -> ServiceIntervention:
    intervention = ServiceIntervention(
        equipment_id=equipment.id,
        description="Revision",
        kind=InterventionKind.REVISION,
        scheduled_date=scheduled,
        status=status,
    )
    db.add(intervention)
    db.flush()
    return intervention


@pytest.mark.parametrize(
    ("a", "b", "expected"),
    [
        ((D(2026, 11, 1), D(2026, 11, 5)), (D(2026, 11, 5), D(2026, 11, 9)), True),
        ((D(2026, 11, 1), D(2026, 11, 5)), (D(2026, 11, 6), D(2026, 11, 9)), False),
        ((D(2026, 11, 1), D(2026, 11, 30)), (D(2026, 11, 10), D(2026, 11, 12)), True),
    ],
)
def test_periods_overlap(a, b, expected):
    assert periods_overlap(*a, *b) is expected
    assert periods_overlap(*b, *a) is expected


def test_periods_overlap_rejects_inverted_range():
    with pytest.raises(ValueError):
        periods_overlap(D(2026, 11, 5), D(2026, 11, 1), D(2026, 11, 1), D(2026, 11, 2))


@pytest.mark.parametrize(
    ("reservation_status", "start", "end", "expected"),
    [
        (ReservationStatus.APPROVED, D(2026, 2, 1), D(2026, 2, 28), False),
        (ReservationStatus.APPROVED, D(2026, 1, 31), D(2026, 2, 28), True),
        (ReservationStatus.APPROVED, D(2026, 2, 1), D(2026, 3, 1), True),
        (ReservationStatus.PENDING, D(2026, 1, 1), D(2026, 3, 1), False),
        (ReservationStatus.REJECTED, D(2026, 1, 1), D(2026, 3, 1), False),
        (ReservationStatus.CANCELLED, D(2026, 1, 1), D(2026, 3, 1), False),
    ],
)
def test_approved_reservations_outside_site_dates(
    db: Session, reservation_status: ReservationStatus, start: date, end: date, expected: bool
) -> None:
    site = Site(
        name="Site", address="Street", budget=0, start_date=D(2026, 1, 1), end_date=D(2026, 12, 31)
    )
    equipment = Equipment(name="Loader", type="loader", serial_no="date-query", hourly_cost=0)
    db.add_all([site, equipment])
    db.flush()
    assert not has_approved_outside_site_dates(db, site.id, D(2026, 2, 1), D(2026, 2, 28))
    db.add(
        Reservation(
            equipment_id=equipment.id,
            site_id=site.id,
            start_date=start,
            end_date=end,
            status=reservation_status,
            requested_by_role="site_manager",
        )
    )
    db.flush()
    assert has_approved_outside_site_dates(db, site.id, D(2026, 2, 1), D(2026, 2, 28)) is expected
    assert not has_approved_outside_site_dates(db, site.id + 1000000, D(2026, 2, 1), D(2026, 2, 28))


@pytest.mark.parametrize(
    ("status", "start", "end", "expected"),
    [
        (ReservationStatus.APPROVED, D(2026, 6, 1), D(2026, 6, 10), True),  # ends in the future
        (ReservationStatus.APPROVED, D(2026, 5, 1), D(2026, 6, 1), True),  # ends today
        (ReservationStatus.APPROVED, D(2026, 5, 1), D(2026, 5, 31), False),  # ended yesterday
        (ReservationStatus.PENDING, D(2026, 6, 1), D(2026, 6, 10), False),
        (ReservationStatus.REJECTED, D(2026, 6, 1), D(2026, 6, 10), False),
        (ReservationStatus.CANCELLED, D(2026, 6, 1), D(2026, 6, 10), False),
    ],
)
def test_has_upcoming_approved_reservation(
    db: Session, status: ReservationStatus, start: date, end: date, expected: bool
) -> None:
    equipment = make_equipment(db)
    other = make_equipment(db)
    assert not has_upcoming_approved_reservation(db, equipment.id, D(2026, 6, 1))
    make_reservation(db, equipment, start, end, status)
    assert has_upcoming_approved_reservation(db, equipment.id, D(2026, 6, 1)) is expected
    assert not has_upcoming_approved_reservation(db, other.id, D(2026, 6, 1))


def test_approved_reservations_outside_site_dates_rejects_inverted_range(db: Session) -> None:
    with pytest.raises(ValueError, match="start date"):
        has_approved_outside_site_dates(db, 1, D(2026, 2, 2), D(2026, 2, 1))


@pytest.mark.parametrize(
    ("start", "end", "expected"),
    [
        (D(2026, 11, 5), D(2026, 11, 9), False),  # ends the day before
        (D(2026, 11, 5), D(2026, 11, 10), True),  # ends on the first booked day
        (D(2026, 11, 20), D(2026, 11, 25), True),  # starts on the last booked day
        (D(2026, 11, 21), D(2026, 11, 25), False),  # starts the day after
        (D(2026, 11, 12), D(2026, 11, 14), True),  # contained in the booking
        (D(2026, 11, 1), D(2026, 11, 30), True),  # contains the booking
        (D(2026, 11, 15), D(2026, 11, 15), True),  # single day inside
    ],
)
def test_find_conflicts_date_boundaries(db, start, end, expected):
    equipment = make_equipment(db)
    reservation = make_reservation(db, equipment)

    conflicts = find_conflicts(db, equipment.id, start, end)

    assert [c.id for c in conflicts] == ([reservation.id] if expected else [])
    if expected:
        assert conflicts[0].kind == "reservation"
        assert conflicts[0].start_date == reservation.start_date
        assert conflicts[0].end_date == reservation.end_date
        assert conflicts[0].status == "approved"


@pytest.mark.parametrize(
    "status",
    [ReservationStatus.PENDING, ReservationStatus.REJECTED, ReservationStatus.CANCELLED],
)
def test_find_conflicts_ignores_reservations_that_are_not_approved(db, status):
    equipment = make_equipment(db)
    make_reservation(db, equipment, status=status)

    assert find_conflicts(db, equipment.id, D(2026, 11, 12), D(2026, 11, 14)) == []


def test_find_conflicts_ignores_other_equipment(db):
    make_reservation(db, make_equipment(db))
    make_intervention(db, make_equipment(db), status=InterventionStatus.IN_PROGRESS)

    assert find_conflicts(db, make_equipment(db).id, D(2026, 11, 12), D(2026, 11, 14)) == []


def test_find_conflicts_planned_maintenance_blocks_only_its_day(db):
    equipment = make_equipment(db)
    intervention = make_intervention(db, equipment)

    conflicts = find_conflicts(db, equipment.id, D(2026, 11, 10), D(2026, 11, 10))

    assert [(c.kind, c.id, c.end_date) for c in conflicts] == [
        ("maintenance", intervention.id, D(2026, 11, 10))
    ]
    assert find_conflicts(db, equipment.id, D(2026, 11, 11), D(2026, 11, 15)) == []


def test_find_conflicts_maintenance_in_progress_blocks_with_no_end(db):
    equipment = make_equipment(db)
    intervention = make_intervention(db, equipment, status=InterventionStatus.IN_PROGRESS)

    conflicts = find_conflicts(db, equipment.id, D(2027, 6, 1), D(2027, 6, 2))

    assert [(c.id, c.end_date, c.status) for c in conflicts] == [
        (intervention.id, None, "in_progress")
    ]
    assert find_conflicts(db, equipment.id, D(2026, 11, 1), D(2026, 11, 9)) == []


def test_find_conflicts_maintenance_started_early_blocks_from_its_start(db):
    equipment = make_equipment(db)
    intervention = make_intervention(
        db, equipment, scheduled=D(2026, 11, 20), status=InterventionStatus.IN_PROGRESS
    )
    intervention.started_at = datetime(2026, 11, 12, 9, 0, tzinfo=UTC)
    db.flush()

    conflicts = find_conflicts(db, equipment.id, D(2026, 11, 14), D(2026, 11, 15))

    assert [(c.id, c.start_date) for c in conflicts] == [(intervention.id, D(2026, 11, 12))]
    assert find_conflicts(db, equipment.id, D(2026, 11, 1), D(2026, 11, 11)) == []


def test_find_conflicts_ignores_finished_maintenance(db):
    equipment = make_equipment(db)
    make_intervention(db, equipment, status=InterventionStatus.DONE)

    assert find_conflicts(db, equipment.id, D(2026, 11, 10), D(2026, 11, 10)) == []


def test_find_conflicts_returns_reservations_and_maintenance_together(db):
    equipment = make_equipment(db)
    make_reservation(db, equipment)
    make_intervention(db, equipment, scheduled=D(2026, 11, 15))

    conflicts = find_conflicts(db, equipment.id, D(2026, 11, 1), D(2026, 11, 30))

    assert [c.kind for c in conflicts] == ["reservation", "maintenance"]


def test_find_conflicts_rejects_inverted_period_even_with_no_bookings(db):
    with pytest.raises(InvalidDataError):
        find_conflicts(db, make_equipment(db).id, D(2026, 11, 5), D(2026, 11, 1))


@pytest.mark.parametrize("status", [EquipmentStatus.AVAILABLE, EquipmentStatus.RESERVED])
def test_ensure_reservable_accepts_free_equipment(db, status):
    equipment = make_equipment(db, status=status)

    ensure_reservable(db, equipment.id, BOOKED_START, BOOKED_END)


@pytest.mark.parametrize(
    "status",
    [EquipmentStatus.DEFECTIVE, EquipmentStatus.IN_SERVICE, EquipmentStatus.RETIRED],
)
def test_ensure_reservable_rejects_blocked_equipment(db, status):
    equipment = make_equipment(db, status=status)

    with pytest.raises(ReservationConflictError, match=status.value) as error:
        ensure_reservable(db, equipment.id, BOOKED_START, BOOKED_END)

    assert error.value.conflicts == []


def test_ensure_reservable_reports_the_overlapping_booking(db):
    equipment = make_equipment(db)
    reservation = make_reservation(db, equipment)

    with pytest.raises(ReservationConflictError) as error:
        ensure_reservable(db, equipment.id, BOOKED_START, BOOKED_START)

    assert [c.id for c in error.value.conflicts] == [reservation.id]


def test_ensure_reservable_rejects_unknown_equipment(db):
    with pytest.raises(NotFoundError):
        ensure_reservable(db, 99999999, BOOKED_START, BOOKED_END)


def new_request(
    equipment_id: int,
    site_id: int,
    start: date = BOOKED_START,
    end: date = BOOKED_END,
    note: str | None = None,
) -> ReservationCreate:
    return ReservationCreate(
        equipment_id=equipment_id, site_id=site_id, start_date=start, end_date=end, note=note
    )


def test_reservation_create_schema_rejects_end_before_start():
    with pytest.raises(ValueError):
        new_request(1, 1, start=BOOKED_END, end=BOOKED_START)


def test_create_reservation_refuses_an_archived_site(db):
    site = make_site(db)
    site.archived = True
    db.flush()

    with pytest.raises(ConflictError, match="Site is archived"):
        create_reservation(db, new_request(make_equipment(db).id, site.id), Role.SITE_MANAGER)


def test_create_reservation_stores_a_pending_request(db):
    data = new_request(make_equipment(db).id, make_site(db).id, note="Foundation works")

    reservation = create_reservation(db, data, Role.SITE_MANAGER)

    assert reservation.id is not None
    assert reservation.status == ReservationStatus.PENDING
    assert reservation.requested_by_role == "site_manager"
    assert reservation.note == "Foundation works"
    assert (reservation.start_date, reservation.end_date) == (BOOKED_START, BOOKED_END)


def test_create_reservation_allows_the_exact_site_period(db):
    site = make_site(db)
    data = new_request(make_equipment(db).id, site.id, site.start_date, site.end_date)

    assert create_reservation(db, data, Role.SITE_MANAGER).status == ReservationStatus.PENDING


@pytest.mark.parametrize(
    ("start", "end"),
    [
        (D(2026, 10, 31), D(2026, 11, 5)),  # starts the day before the site opens
        (D(2026, 12, 20), D(2027, 1, 1)),  # ends the day after the site closes
    ],
)
def test_create_reservation_rejects_dates_outside_the_site_period(db, start, end):
    data = new_request(make_equipment(db).id, make_site(db).id, start, end)

    with pytest.raises(InvalidDataError, match="site dates"):
        create_reservation(db, data, Role.SITE_MANAGER)


def test_create_reservation_rejects_unknown_site(db):
    with pytest.raises(NotFoundError, match="Site"):
        create_reservation(db, new_request(make_equipment(db).id, 99999999), Role.SITE_MANAGER)


def test_create_reservation_rejects_unknown_equipment(db):
    with pytest.raises(NotFoundError, match="Equipment"):
        create_reservation(db, new_request(99999999, make_site(db).id), Role.SITE_MANAGER)


def test_create_reservation_rejects_double_booking(db):
    equipment = make_equipment(db)
    make_reservation(db, equipment)

    with pytest.raises(ReservationConflictError):
        create_reservation(db, new_request(equipment.id, make_site(db).id), Role.SITE_MANAGER)


def test_create_reservation_allows_overlapping_pending_requests(db):
    equipment = make_equipment(db)
    site = make_site(db)

    create_reservation(db, new_request(equipment.id, site.id), Role.SITE_MANAGER)
    second = create_reservation(db, new_request(equipment.id, site.id), Role.SITE_MANAGER)

    assert second.status == ReservationStatus.PENDING


def test_list_reservations_filters_by_site_equipment_and_status(db):
    first_equipment, second_equipment = make_equipment(db), make_equipment(db)
    first = make_reservation(db, first_equipment, status=ReservationStatus.PENDING)
    second = make_reservation(db, second_equipment, status=ReservationStatus.APPROVED)

    assert {first.id, second.id} <= {r.id for r in list_reservations(db)}
    assert [r.id for r in list_reservations(db, site_id=first.site_id)] == [first.id]
    assert [r.id for r in list_reservations(db, equipment_id=second_equipment.id)] == [second.id]
    assert first.id in {r.id for r in list_reservations(db, status=ReservationStatus.PENDING)}
    assert first.id not in {r.id for r in list_reservations(db, status=ReservationStatus.APPROVED)}
    combined = list_reservations(
        db, equipment_id=first_equipment.id, status=ReservationStatus.APPROVED
    )
    assert combined == []


def test_list_reservations_orders_by_start_date(db):
    equipment = make_equipment(db)
    later = make_reservation(db, equipment, start=D(2026, 12, 1), end=D(2026, 12, 2))
    earlier = make_reservation(db, equipment, start=D(2026, 11, 1), end=D(2026, 11, 2))

    assert [r.id for r in list_reservations(db, equipment_id=equipment.id)] == [
        earlier.id,
        later.id,
    ]


def test_approve_reservation_approves_a_pending_request(db):
    reservation = make_reservation(db, make_equipment(db), status=ReservationStatus.PENDING)

    approved = approve_reservation(db, reservation.id)

    assert approved.status == ReservationStatus.APPROVED


def test_approve_reservation_rechecks_conflicts(db):
    equipment = make_equipment(db)
    first = make_reservation(db, equipment, status=ReservationStatus.PENDING)
    second = make_reservation(db, equipment, status=ReservationStatus.PENDING)
    approve_reservation(db, first.id)

    with pytest.raises(ReservationConflictError) as error:
        approve_reservation(db, second.id)

    assert [c.id for c in error.value.conflicts] == [first.id]
    assert second.status == ReservationStatus.PENDING


def test_approve_reservation_rejects_equipment_that_broke_after_the_request(db):
    equipment = make_equipment(db)
    reservation = make_reservation(db, equipment, status=ReservationStatus.PENDING)
    equipment.status = EquipmentStatus.DEFECTIVE
    db.flush()

    with pytest.raises(ReservationConflictError):
        approve_reservation(db, reservation.id)


def test_approve_reservation_rejects_dates_the_site_no_longer_covers(db):
    reservation = make_reservation(db, make_equipment(db), status=ReservationStatus.PENDING)
    db.get(Site, reservation.site_id).end_date = D(2026, 11, 15)
    db.flush()

    with pytest.raises(ConflictError, match="site dates"):
        approve_reservation(db, reservation.id)

    assert reservation.status == ReservationStatus.PENDING


@pytest.mark.parametrize("action", [approve_reservation, reject_reservation])
@pytest.mark.parametrize(
    "status",
    [ReservationStatus.APPROVED, ReservationStatus.REJECTED, ReservationStatus.CANCELLED],
)
def test_decisions_need_a_pending_request(db, action, status):
    reservation = make_reservation(db, make_equipment(db), status=status)

    with pytest.raises(ConflictError):
        action(db, reservation.id)

    assert reservation.status == status


def test_reject_reservation_rejects_a_pending_request(db):
    reservation = make_reservation(db, make_equipment(db), status=ReservationStatus.PENDING)

    rejected = reject_reservation(db, reservation.id)

    assert rejected.status == ReservationStatus.REJECTED


def test_cancel_pending_reservation_cancels_it(db):
    reservation = make_reservation(db, make_equipment(db), status=ReservationStatus.PENDING)

    cancelled = cancel_reservation(db, reservation.id)

    assert cancelled.status == ReservationStatus.CANCELLED


def test_cancel_approved_reservation_before_start(db):
    reservation = make_reservation(
        db,
        make_equipment(db),
        start=D(2099, 11, 10),
        end=D(2099, 11, 20),
        status=ReservationStatus.APPROVED,
    )

    cancelled = cancel_reservation(db, reservation.id)

    assert cancelled.status == ReservationStatus.CANCELLED


def test_cancel_approved_reservation_on_or_after_start_is_rejected(db):
    reservation = make_reservation(
        db,
        make_equipment(db),
        start=D(2026, 11, 10),
        end=D(2026, 11, 20),
        status=ReservationStatus.APPROVED,
    )

    with pytest.raises(ConflictError, match="before their start date"):
        cancel_reservation(db, reservation.id)

    assert reservation.status == ReservationStatus.APPROVED


@pytest.mark.parametrize("status", [ReservationStatus.REJECTED, ReservationStatus.CANCELLED])
def test_cancel_reservation_rejects_finished_requests(db, status):
    reservation = make_reservation(db, make_equipment(db), status=status)

    with pytest.raises(ConflictError):
        cancel_reservation(db, reservation.id)


def test_cancelling_frees_the_period(db):
    equipment = make_equipment(db)
    reservation = make_reservation(
        db, equipment, start=D(2099, 11, 10), end=D(2099, 11, 20), status=ReservationStatus.APPROVED
    )

    cancel_reservation(db, reservation.id)

    assert find_conflicts(db, equipment.id, D(2099, 11, 10), D(2099, 11, 20)) == []


@pytest.mark.parametrize("action", [approve_reservation, reject_reservation, cancel_reservation])
def test_actions_reject_unknown_reservation(db, action):
    with pytest.raises(NotFoundError):
        action(db, 99999999)


def test_find_alternatives_returns_free_equipment_of_the_same_type_cheapest_first(db):
    requested = make_equipment(db, type_="crane-x")
    expensive = make_equipment(db, type_="crane-x", hourly_cost=90)
    cheap = make_equipment(db, type_="crane-x", hourly_cost=30)
    make_equipment(db, type_="loader-x", hourly_cost=1)

    alternatives = find_alternatives(db, requested.id, BOOKED_START, BOOKED_END)

    assert [e.id for e in alternatives] == [cheap.id, expensive.id]


def test_find_alternatives_breaks_cost_ties_by_id(db):
    requested = make_equipment(db, type_="crane-x")
    first = make_equipment(db, type_="crane-x", hourly_cost=30)
    second = make_equipment(db, type_="crane-x", hourly_cost=30)

    alternatives = find_alternatives(db, requested.id, BOOKED_START, BOOKED_END)

    assert [e.id for e in alternatives] == [first.id, second.id]


@pytest.mark.parametrize(
    "status",
    [EquipmentStatus.DEFECTIVE, EquipmentStatus.IN_SERVICE, EquipmentStatus.RETIRED],
)
def test_find_alternatives_excludes_blocked_equipment(db, status):
    requested = make_equipment(db, type_="crane-x")
    make_equipment(db, type_="crane-x", status=status)

    assert find_alternatives(db, requested.id, BOOKED_START, BOOKED_END) == []


def test_find_alternatives_excludes_booked_equipment_and_maintenance(db):
    requested = make_equipment(db, type_="crane-x")
    make_reservation(db, make_equipment(db, type_="crane-x"))
    make_intervention(db, make_equipment(db, type_="crane-x"))

    assert find_alternatives(db, requested.id, BOOKED_START, BOOKED_END) == []


def test_find_alternatives_includes_equipment_free_outside_its_bookings(db):
    requested = make_equipment(db, type_="crane-x")
    free = make_equipment(db, type_="crane-x")
    make_reservation(db, free, start=D(2026, 12, 1), end=D(2026, 12, 5))

    alternatives = find_alternatives(db, requested.id, BOOKED_START, BOOKED_END)

    assert [e.id for e in alternatives] == [free.id]


def test_find_alternatives_rejects_unknown_equipment(db):
    with pytest.raises(NotFoundError):
        find_alternatives(db, 99999999, BOOKED_START, BOOKED_END)


def test_find_alternatives_rejects_inverted_period(db):
    with pytest.raises(InvalidDataError):
        find_alternatives(db, make_equipment(db).id, BOOKED_END, BOOKED_START)


def test_ensure_reservable_offers_alternatives_for_a_booked_machine(db):
    type_ = f"type-{uuid4().hex}"
    equipment = make_equipment(db, type_=type_)
    make_reservation(db, equipment)
    free = make_equipment(db, type_=type_)

    with pytest.raises(ReservationConflictError) as error:
        ensure_reservable(db, equipment.id, BOOKED_START, BOOKED_END)

    assert [a.id for a in error.value.alternatives] == [free.id]


def test_ensure_reservable_offers_alternatives_for_a_blocked_machine(db):
    type_ = f"type-{uuid4().hex}"
    equipment = make_equipment(db, type_=type_, status=EquipmentStatus.DEFECTIVE)
    free = make_equipment(db, type_=type_)

    with pytest.raises(ReservationConflictError) as error:
        ensure_reservable(db, equipment.id, BOOKED_START, BOOKED_END)

    assert [a.id for a in error.value.alternatives] == [free.id]


def test_reservation_conflict_error_defaults_to_no_alternatives():
    assert ReservationConflictError("Busy", []).alternatives == []


def test_ensure_reservable_rejects_overdue_equipment(db: Session) -> None:
    type_ = f"type-{uuid4().hex}"
    equipment = make_equipment(
        db,
        type_=type_,
        status=EquipmentStatus.AVAILABLE,
    )
    equipment.service_interval_days = 1
    equipment.last_service_at = datetime(2020, 1, 1, tzinfo=UTC)
    db.flush()

    free_alternative = make_equipment(db, type_=type_)

    with pytest.raises(ReservationConflictError, match="overdue for service") as error:
        ensure_reservable(db, equipment.id, BOOKED_START, BOOKED_END)

    assert [a.id for a in error.value.alternatives] == [free_alternative.id]


def test_find_alternatives_excludes_overdue_equipment(db: Session) -> None:
    requested = make_equipment(db, type_="crane-overdue")
    overdue = make_equipment(db, type_="crane-overdue")
    overdue.service_interval_days = 1
    overdue.last_service_at = datetime(2020, 1, 1, tzinfo=UTC)
    db.flush()

    assert find_alternatives(db, requested.id, BOOKED_START, BOOKED_END) == []

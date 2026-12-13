"""The demo seed is deterministic, idempotent and matches the demo scenario."""

import math
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import Role
from app.main import app
from app.modules.equipment.models import Equipment, EquipmentStatus
from app.modules.logistics.models import Location, LocationKind, Transfer, TransferStatus
from app.modules.logistics.service import list_latest_positions
from app.modules.maintenance.models import (
    InterventionPart,
    InterventionStatus,
    ServiceIntervention,
)
from app.modules.maintenance.rules import is_service_due
from app.modules.operations.models import UsageLog
from app.modules.reservations.models import Reservation, ReservationStatus
from app.modules.sites.models import Site
from app.modules.users.models import User
from seed import ANCHOR, DEMO_PASSWORD, seed
from seed_geo import DEPOT_NAME, ROUTES, SITE_AREAS

EXPECTED = {
    "sites": 4,
    "locations": 5,
    "equipment": 30,
    "reservations": 26,
    "transfers": 4,
    "defects": 3,
    "interventions": 3,
    "parts": 4,
    "usage_logs": 21,
    "equipment_positions": 87,
}


def count(db: Session, model: type) -> int:
    return db.scalar(select(func.count()).select_from(model)) or 0


def test_seed_creates_the_demo_dataset_and_is_idempotent(db: Session) -> None:
    assert seed(db, reset=True) == EXPECTED

    assert count(db, Site) == EXPECTED["sites"]
    assert count(db, Location) == EXPECTED["locations"]
    assert count(db, Equipment) == EXPECTED["equipment"]
    assert count(db, Reservation) == EXPECTED["reservations"]
    assert count(db, ServiceIntervention) == EXPECTED["interventions"]
    assert count(db, InterventionPart) == EXPECTED["parts"]
    assert count(db, UsageLog) == EXPECTED["usage_logs"]
    from app.modules.logistics.models import EquipmentPosition

    assert count(db, EquipmentPosition) == EXPECTED["equipment_positions"]

    # A second run must not duplicate anything.
    assert seed(db) == {}
    assert count(db, Equipment) == EXPECTED["equipment"]
    assert count(db, Reservation) == EXPECTED["reservations"]


def test_seed_builds_the_demo_scenarios(db: Session) -> None:
    seed(db, reset=True)

    machines = {machine.serial_no: machine for machine in db.scalars(select(Equipment)).all()}
    assert machines["DEMO-EXC-03"].status == EquipmentStatus.DEFECTIVE
    assert machines["DEMO-LOA-02"].status == EquipmentStatus.IN_SERVICE
    assert machines["DEMO-COM-03"].status == EquipmentStatus.RETIRED

    exc_01 = machines["DEMO-EXC-01"]
    exc_01_reservations = db.scalars(
        select(Reservation).where(Reservation.equipment_id == exc_01.id)
    ).all()
    approved = [r for r in exc_01_reservations if r.status == ReservationStatus.APPROVED]
    pending = [r for r in exc_01_reservations if r.status == ReservationStatus.PENDING]
    assert len(approved) == 1
    assert len(pending) == 1
    assert pending[0].start_date <= approved[0].end_date
    assert pending[0].end_date >= approved[0].start_date

    jobs = db.scalars(select(ServiceIntervention)).all()
    assert {job.status for job in jobs} == {
        InterventionStatus.PLANNED,
        InterventionStatus.IN_PROGRESS,
        InterventionStatus.DONE,
    }
    assert any(part.unit_cost == Decimal("450.00") for part in db.scalars(select(InterventionPart)))


def test_seed_costs_show_over_budget_and_near_budget(
    db: Session, auth_headers: Callable[[Role], dict[str, str]]
) -> None:
    seed(db, reset=True)
    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app, headers=auth_headers(Role.FLEET_MANAGER)) as client:
            response = client.get("/api/v1/dashboard/costs")
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 200
    sites = {site["site_name"]: site for site in response.json()["sites"]}
    over = sites["Pipera Business Park"]
    near = sites["Dambovita Bridge"]
    assert over["over_budget"] is True
    assert over["spent"] > over["budget"]
    assert over["remaining"] < 0
    assert near["over_budget"] is False
    assert 85 <= near["percent_used"] < 100


def test_seed_reset_removes_existing_fleet_data(db: Session) -> None:
    seed(db, reset=True)
    db.add(
        Site(
            name="Temporary site",
            address="Elsewhere",
            budget=Decimal("1.00"),
            start_date=date(2099, 1, 1),
            end_date=date(2099, 12, 31),
        )
    )
    db.commit()
    assert count(db, Site) == EXPECTED["sites"] + 1

    seed(db, reset=True)

    assert count(db, Site) == EXPECTED["sites"]
    assert count(db, Equipment) == EXPECTED["equipment"]


DEMO_ACCOUNTS = {
    "fleet@demo.ro": ("Fleet Manager", Role.FLEET_MANAGER),
    "site@demo.ro": ("Site Manager", Role.SITE_MANAGER),
    "mechanic@demo.ro": ("Mechanic", Role.MECHANIC),
    "operator@demo.ro": ("Operator", Role.OPERATOR),
}


def test_seed_reset_leaves_only_the_demo_accounts_as_seeded(db: Session) -> None:
    from pwdlib import PasswordHash

    hasher = PasswordHash.recommended()
    seed(db, reset=True)
    db.add(
        User(
            email="account-leftover@example.test",
            full_name="Account to manage",
            role=Role.OPERATOR,
            password_hash=hasher.hash("initial-demo-password"),
        )
    )
    operator = db.scalars(select(User).where(User.email == "operator@demo.ro")).one()
    operator.full_name = "Renamed by a test"
    operator.role = Role.MECHANIC
    operator.is_active = False
    operator.password_hash = hasher.hash("changed-password")
    db.commit()

    seed(db, reset=True)
    db.expire_all()

    users = {user.email: user for user in db.scalars(select(User)).all()}
    assert set(users) == set(DEMO_ACCOUNTS)
    for email, (name, role) in DEMO_ACCOUNTS.items():
        user = users[email]
        assert (user.full_name, user.role, user.is_active) == (name, role, True)
        assert hasher.verify(DEMO_PASSWORD, user.password_hash)


def test_seed_without_reset_keeps_other_accounts(db: Session) -> None:
    seed(db, reset=True)
    db.add(
        User(
            email="teammate@example.test",
            full_name="Teammate",
            role=Role.MECHANIC,
            password_hash="x",
        )
    )
    db.commit()

    assert seed(db) == {}

    assert db.scalars(select(User).where(User.email == "teammate@example.test")).one()


def machines_by_serial(db: Session) -> dict[str, Equipment]:
    return {machine.serial_no: machine for machine in db.scalars(select(Equipment)).all()}


def booking_dates(db: Session, machine: Equipment) -> list[tuple[date, date]]:
    reservations = db.scalars(select(Reservation).where(Reservation.equipment_id == machine.id))
    return sorted((r.start_date, r.end_date) for r in reservations)


def test_seed_dates_move_with_the_run_date(db: Session) -> None:
    seed(db, reset=True, today=ANCHOR)
    exc_01 = machines_by_serial(db)["DEMO-EXC-01"]
    before = booking_dates(db, exc_01)
    service_before = exc_01.last_service_at

    later = ANCHOR + timedelta(days=45)
    seed(db, reset=True, today=later)
    exc_01 = machines_by_serial(db)["DEMO-EXC-01"]
    after = booking_dates(db, exc_01)

    shift = timedelta(days=45)
    assert after == [(start + shift, end + shift) for start, end in before]
    assert exc_01.last_service_at == service_before + shift
    site = db.scalars(select(Site).where(Site.name == "Pipera Business Park")).one()
    assert site.start_date == date(2026, 11, 1) + shift
    assert max(log.date for log in db.scalars(select(UsageLog))) < later


def test_seed_service_due_matches_the_bookings_on_any_run_date(db: Session) -> None:
    for today in (ANCHOR, ANCHOR + timedelta(days=60)):
        seed(db, reset=True, today=today)
        machines = machines_by_serial(db)
        overdue = {serial for serial, machine in machines.items() if is_service_due(machine, today)}

        # CAT D6 holds an approved booking, so it must not be overdue (#92).
        assert "DEMO-BUL-01" not in overdue
        # The service-due widget still shows overdue machines.
        assert {"DEMO-BUL-03", "DEMO-EXC-03"} <= overdue
        approved_overdue = db.scalars(
            select(Reservation).where(
                Reservation.status == ReservationStatus.APPROVED,
                Reservation.end_date >= today,
                Reservation.equipment_id.in_([machines[serial].id for serial in overdue]),
            )
        ).all()
        assert approved_overdue == []


def test_seed_usage_logs_fit_the_bookings_and_engine_hours(db: Session) -> None:
    seed(db, reset=True, today=ANCHOR)
    approved = db.scalars(
        select(Reservation).where(Reservation.status == ReservationStatus.APPROVED)
    ).all()
    logs = db.scalars(select(UsageLog)).all()
    assert logs

    for log in logs:
        assert log.date < ANCHOR
        assert log.hours > 0 and log.fuel_liters > 0
        assert any(
            r.equipment_id == log.equipment_id
            and r.site_id == log.site_id
            and r.start_date <= log.date <= r.end_date
            for r in approved
        ), f"usage log on {log.date} has no matching approved booking"

    for machine in db.scalars(select(Equipment)).all():
        logged = sum((log.hours for log in logs if log.equipment_id == machine.id), Decimal(0))
        assert logged <= machine.engine_hours - (machine.last_service_hours or 0)


def test_seed_places_every_machine_where_it_works_today(db: Session) -> None:
    run_date = ANCHOR + timedelta(days=20)
    seed(db, reset=True, today=run_date)

    depots = db.scalars(select(Location).where(Location.kind == LocationKind.DEPOT)).all()
    assert [depot.name for depot in depots] == ["Main depot"]
    depot = depots[0]
    for site in db.scalars(select(Site)).all():
        assert site.location is not None
        assert site.location.name == site.name
        assert site.lat is not None and site.lng is not None

    for machine in db.scalars(select(Equipment)).all():
        working = db.scalars(
            select(Reservation).where(
                Reservation.equipment_id == machine.id,
                Reservation.status == ReservationStatus.APPROVED,
                Reservation.start_date <= run_date,
                Reservation.end_date >= run_date,
            )
        ).first()
        assert machine.location is not None, machine.serial_no
        if working is None:
            assert machine.location_id == depot.id, machine.serial_no
        else:
            assert machine.location.site_id == working.site_id, machine.serial_no

    at_sites = db.scalar(
        select(func.count()).select_from(Equipment).where(Equipment.location_id != depot.id)
    )
    assert at_sites == 15


def test_seed_transfers_fit_where_machines_are(db: Session) -> None:
    run_date = ANCHOR + timedelta(days=3)
    seed(db, reset=True, today=run_date)

    all_transfers = db.scalars(select(Transfer)).all()
    assert {t.status for t in all_transfers} == {
        TransferStatus.COMPLETED,
        TransferStatus.APPROVED,
        TransferStatus.REQUESTED,
    }
    # The transfer dated today is the one the GPS simulator drives; see its own test.
    transfers = {t.status: t for t in all_transfers if t.transfer_date != run_date}

    done = transfers[TransferStatus.COMPLETED]
    assert done.completed_at is not None
    assert done.transfer_date < run_date
    # A completed transfer left the machine at its destination.
    assert done.equipment.location_id == done.to_location_id

    for status in (TransferStatus.APPROVED, TransferStatus.REQUESTED):
        open_transfer = transfers[status]
        assert open_transfer.transfer_date > run_date
        assert open_transfer.completed_at is None
        # Still where it starts from, and booked at the destination the next day.
        assert open_transfer.equipment.location_id == open_transfer.from_location_id
        booking = db.scalars(
            select(Reservation).where(
                Reservation.equipment_id == open_transfer.equipment_id,
                Reservation.status == ReservationStatus.APPROVED,
                Reservation.start_date == open_transfer.transfer_date + timedelta(days=1),
            )
        ).one()
        assert booking.site_id == open_transfer.to_location.site_id
        assert open_transfer.requested_by.email == "site@demo.ro"


NOW = datetime(2026, 12, 12, 12, 0, tzinfo=UTC)


def inside(point: tuple[float, float], ring: list[list[float]]) -> bool:
    """Ray casting: is (lng, lat) inside the closed ring?"""
    x, y = point
    result = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:], strict=False):
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
            result = not result
    return result


def metres(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat = math.radians((a[1] + b[1]) / 2)
    return math.hypot((a[0] - b[0]) * 111_320 * math.cos(lat), (a[1] - b[1]) * 111_320)


def test_seed_site_points_lie_inside_their_work_areas(db: Session) -> None:
    seed(db, reset=True)

    for site in db.scalars(select(Site)).all():
        assert site.boundary is not None, site.name
        assert inside((float(site.lng), float(site.lat)), site.boundary), site.name
    depot = db.scalars(select(Location).where(Location.kind == LocationKind.DEPOT)).one()
    assert depot.boundary is not None
    assert inside((float(depot.lng), float(depot.lat)), depot.boundary)


def test_seed_depot_machines_get_distinct_bays_inside_the_yard(db: Session) -> None:
    seed(db, reset=True, now=NOW)
    depot = db.scalars(select(Location).where(Location.kind == LocationKind.DEPOT)).one()

    rows = list_latest_positions(db, location_id=depot.id, now=NOW)

    spots = {(float(row.lng), float(row.lat)) for row in rows}
    assert len(rows) >= 10
    assert len(spots) == len(rows)
    assert all(inside(spot, depot.boundary) for spot in spots)


def test_seed_gives_every_working_machine_a_fresh_fix_except_the_broken_tracker(
    db: Session,
) -> None:
    seed(db, reset=True, now=NOW)
    serials = dict(db.execute(select(Equipment.id, Equipment.serial_no)).all())

    rows = list_latest_positions(db, now=NOW)

    offline = {serials[row.equipment_id] for row in rows if row.is_offline}
    assert offline == {"DEMO-BHL-01"}
    broken = next(row for row in rows if serials[row.equipment_id] == "DEMO-BHL-01")
    assert broken.recorded_at <= NOW - timedelta(hours=3)
    working = db.scalar(
        select(func.count())
        .select_from(Equipment)
        .where(Equipment.status != EquipmentStatus.RETIRED)
    )
    assert len(rows) == working


def test_seed_site_machines_start_inside_their_work_area(db: Session) -> None:
    seed(db, reset=True, now=NOW)

    for site in db.scalars(select(Site)).all():
        for row in list_latest_positions(db, location_id=site.location_id, now=NOW):
            assert inside((float(row.lng), float(row.lat)), site.boundary), site.name


def test_seed_has_a_transfer_to_drive_today(db: Session) -> None:
    run_date = ANCHOR + timedelta(days=4)
    seed(db, reset=True, today=run_date)

    today = db.scalars(
        select(Transfer).where(
            Transfer.transfer_date == run_date, Transfer.status == TransferStatus.APPROVED
        )
    ).one()
    assert today.from_location.name == DEPOT_NAME
    assert today.to_location.name == "North Ring Road"
    assert today.equipment.location_id == today.from_location_id


def test_seed_routes_connect_depot_and_sites(db: Session) -> None:
    seed(db, reset=True)
    depot = db.scalars(select(Location).where(Location.kind == LocationKind.DEPOT)).one()
    depot_point = (float(depot.lng), float(depot.lat))

    for site in db.scalars(select(Site)).all():
        route = ROUTES[(DEPOT_NAME, site.name)]
        assert metres(tuple(route[0]), depot_point) < 300, site.name
        assert metres(tuple(route[-1]), (float(site.lng), float(site.lat))) < 300, site.name
        assert ROUTES[(site.name, DEPOT_NAME)] == route[::-1]
        assert set(SITE_AREAS) >= {site.name}

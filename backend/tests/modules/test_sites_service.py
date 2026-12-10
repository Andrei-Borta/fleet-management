"""Service coverage for site CRUD and reservation-history protection."""

from datetime import date, timedelta
from decimal import Decimal

import pytest
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError
from app.modules.equipment.models import Equipment
from app.modules.logistics.models import Location, LocationKind
from app.modules.logistics.service import site_location
from app.modules.reservations.models import Reservation, ReservationStatus
from app.modules.sites import service
from app.modules.sites.models import Site
from app.modules.sites.schemas import SiteCreate, SiteUpdate
from tests.modules.test_locations_service import (
    clear_locations,
    make_depot,
    make_equipment,
)


@pytest.fixture
def site_data() -> SiteCreate:
    return SiteCreate(
        name="North site",
        address="Main Street",
        budget=Decimal("1200.50"),
        start_date=date(2026, 1, 1),
        end_date=date(2026, 12, 31),
    )


def test_create_list_and_get_sites(db: Session, site_data: SiteCreate) -> None:
    site = service.create_site(db, site_data)
    assert site.id is not None
    assert site.budget == Decimal("1200.50")
    assert service.get_site(db, site.id).name == "North site"
    assert site.id in [item.id for item in service.list_sites(db)]


@pytest.mark.parametrize("operation", ["get", "update", "archive"])
def test_missing_site_raises_not_found(db: Session, operation: str) -> None:
    with pytest.raises(NotFoundError, match="Site not found"):
        if operation == "get":
            service.get_site(db, 99999999)
        elif operation == "update":
            service.update_site(db, 99999999, SiteUpdate(name="New"))
        else:
            service.archive_site(db, 99999999)


def test_update_site_partial_and_same_day(db: Session, site_data: SiteCreate) -> None:
    site = service.create_site(db, site_data)
    updated = service.update_site(
        db, site.id, SiteUpdate(name="South", start_date=date(2026, 12, 31))
    )
    assert updated.name == "South"
    assert updated.address == "Main Street"
    assert updated.start_date == updated.end_date
    assert service.update_site(db, site.id, SiteUpdate()).id == site.id


@pytest.mark.parametrize(
    "changes",
    [SiteUpdate(start_date=date(2027, 1, 1)), SiteUpdate(end_date=date(2025, 12, 31))],
)
def test_update_rejects_invalid_dates_without_mutation(
    db: Session, site_data: SiteCreate, changes: SiteUpdate
) -> None:
    site = service.create_site(db, site_data)
    with pytest.raises(ValueError, match="end_date"):
        service.update_site(db, site.id, changes)
    assert site.start_date == date(2026, 1, 1)
    assert site.end_date == date(2026, 12, 31)


def test_update_rejects_dates_excluding_approved_reservation(
    db: Session, site_data: SiteCreate
) -> None:
    site = service.create_site(db, site_data)
    equipment = Equipment(name="Loader", type="loader", serial_no="site-date", hourly_cost=10)
    db.add(equipment)
    db.flush()
    db.add(
        Reservation(
            equipment_id=equipment.id,
            site_id=site.id,
            start_date=date(2026, 5, 10),
            end_date=date(2026, 5, 20),
            status=ReservationStatus.APPROVED,
            requested_by_role="site_manager",
        )
    )
    db.commit()
    for changes in (
        SiteUpdate(start_date=date(2026, 5, 11)),
        SiteUpdate(end_date=date(2026, 5, 19)),
    ):
        with pytest.raises(ConflictError, match="approved reservations"):
            service.update_site(db, site.id, changes)
        assert site.start_date == date(2026, 1, 1)
        assert site.end_date == date(2026, 12, 31)
    updated = service.update_site(
        db,
        site.id,
        SiteUpdate(
            start_date=date(2026, 5, 10),
            end_date=date(2026, 5, 20),
        ),
    )
    assert updated.start_date == date(2026, 5, 10)
    assert updated.end_date == date(2026, 5, 20)


def test_archive_unreferenced_site_hides_it(db: Session, site_data: SiteCreate) -> None:
    site = service.create_site(db, site_data)
    site_id = site.id
    service.archive_site(db, site_id)
    service.archive_site(db, site_id)  # archiving again changes nothing
    archived = db.get(Site, site_id)
    assert archived is not None
    assert archived.archived is True
    assert site_id not in [item.id for item in service.list_sites(db)]
    assert site_id in [item.id for item in service.list_sites(db, include_archived=True)]


@pytest.mark.parametrize(
    ("reservation_status", "start_offset", "end_offset", "allowed"),
    [
        (ReservationStatus.APPROVED, 1, 2, False),
        (ReservationStatus.APPROVED, -2, 0, False),  # still running today
        (ReservationStatus.PENDING, 1, 2, False),
        (ReservationStatus.APPROVED, -2, -1, True),
        (ReservationStatus.PENDING, -2, -1, True),
        (ReservationStatus.REJECTED, 1, 2, True),
        (ReservationStatus.CANCELLED, 1, 2, True),
    ],
)
def test_archive_site_needs_its_bookings_to_be_over(
    db: Session,
    site_data: SiteCreate,
    reservation_status: ReservationStatus,
    start_offset: int,
    end_offset: int,
    allowed: bool,
) -> None:
    site = service.create_site(db, site_data)
    site_id = site.id
    equipment = Equipment(name="Loader", type="loader", serial_no="site-test", hourly_cost=10)
    db.add(equipment)
    db.flush()
    today = date.today()
    reservation = Reservation(
        equipment_id=equipment.id,
        site_id=site_id,
        start_date=today + timedelta(days=start_offset),
        end_date=today + timedelta(days=end_offset),
        status=reservation_status,
        requested_by_role="site_manager",
    )
    db.add(reservation)
    db.commit()
    if not allowed:
        with pytest.raises(ConflictError, match="pending or upcoming reservations"):
            service.archive_site(db, site_id)
        with pytest.raises(ConflictError, match="pending or upcoming reservations"):
            service.update_site(db, site_id, SiteUpdate(archived=True))
        assert db.get(Site, site_id).archived is False
        return
    service.archive_site(db, site_id)
    assert db.get(Site, site_id).archived is True
    # History is kept.
    assert db.scalar(select(Reservation).where(Reservation.site_id == site_id)) is not None


def test_create_site_creates_its_location(db: Session, site_data: SiteCreate) -> None:
    data = site_data.model_copy(update={"lat": Decimal("44.43"), "lng": Decimal("26.09")})

    site = service.create_site(db, data)

    location = site_location(db, site.id)
    assert location is not None
    assert location.kind == LocationKind.SITE
    assert (location.name, location.address) == ("North site", "Main Street")
    assert (site.location_id, site.lat, site.lng) == (
        location.id,
        Decimal("44.430000"),
        Decimal("26.090000"),
    )


def test_create_site_without_coordinates_leaves_them_unset(
    db: Session, site_data: SiteCreate
) -> None:
    clear_locations(db)
    make_depot(db, lat="44.409500", lng="26.201800")

    site = service.create_site(db, site_data)

    assert (site.lat, site.lng) == (None, None)


def test_update_site_keeps_its_location_in_sync(db: Session, site_data: SiteCreate) -> None:
    site = service.create_site(db, site_data)

    service.update_site(db, site.id, SiteUpdate(name="Renamed", address="New Street 9"))
    location = site_location(db, site.id)
    assert location is not None
    assert (location.name, location.address) == ("Renamed", "New Street 9")

    updated = service.update_site(db, site.id, SiteUpdate(lat=Decimal("45.5"), lng=Decimal("25.5")))
    assert (updated.lat, updated.lng) == (Decimal("45.500000"), Decimal("25.500000"))
    assert updated.location_id == location.id


def test_update_site_creates_a_missing_location(db: Session) -> None:
    site = Site(
        name="Legacy site",
        address="Old Street",
        budget=1,
        start_date=date(2026, 1, 1),
        end_date=date(2026, 2, 1),
    )
    db.add(site)
    db.flush()

    service.update_site(db, site.id, SiteUpdate(budget=Decimal("2")))

    location = site_location(db, site.id)
    assert location is not None
    assert location.name == "Legacy site"


def test_site_without_location_has_no_coordinates(db: Session) -> None:
    site = Site(
        name="Bare site",
        address="Street",
        budget=1,
        start_date=date(2026, 1, 1),
        end_date=date(2026, 2, 1),
    )

    assert (site.location_id, site.lat, site.lng) == (None, None, None)


def test_archive_site_keeps_its_location_and_history(db: Session, site_data: SiteCreate) -> None:
    site = service.create_site(db, site_data)
    location_id = site.location_id

    service.archive_site(db, site.id)

    assert db.get(Site, site.id).archived is True
    assert db.get(Location, location_id) is not None

    restored = service.update_site(db, site.id, SiteUpdate(archived=False))
    assert restored.archived is False


def test_archive_site_refuses_while_machines_are_there(db: Session, site_data: SiteCreate) -> None:
    site = service.create_site(db, site_data)
    location = site_location(db, site.id)
    make_equipment(db, location)

    with pytest.raises(ConflictError, match="move them first"):
        service.archive_site(db, site.id)
    with pytest.raises(ConflictError, match="move them first"):
        service.update_site(db, site.id, SiteUpdate(archived=True))
    assert db.get(Site, site.id).archived is False


@pytest.mark.parametrize("coordinates", [{"lat": Decimal("44")}, {"lng": Decimal("26")}])
def test_site_coordinates_go_together(
    site_data: SiteCreate, coordinates: dict[str, Decimal]
) -> None:
    with pytest.raises(ValidationError, match="lat and lng must be given together"):
        SiteCreate(**{**site_data.model_dump(), **coordinates})
    with pytest.raises(ValidationError, match="lat and lng must be given together"):
        SiteUpdate(**coordinates)


@pytest.mark.parametrize("field", ["lat", "lng"])
def test_site_update_rejects_null_coordinates(field: str) -> None:
    with pytest.raises(ValidationError):
        SiteUpdate(**{"lat": Decimal("44"), "lng": Decimal("26"), field: None})

"""Service coverage for locations: depots, site locations and where machines are."""

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import delete, update
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError
from app.modules.equipment.models import Equipment, EquipmentStatus
from app.modules.logistics import service
from app.modules.logistics.models import EquipmentPosition, Location, LocationKind, Transfer
from app.modules.logistics.schemas import DepotCreate, DepotUpdate, PositionCreate
from app.modules.sites.models import Site


def clear_locations(db: Session) -> None:
    """Start from an empty locations table; the test transaction restores it afterwards."""
    db.execute(update(Equipment).values(location_id=None))
    # Transfers point at locations, and old fixes would join the results (a seeded dev database
    # has both).
    db.execute(delete(Transfer))
    db.execute(delete(EquipmentPosition))
    db.execute(delete(Location))
    db.flush()


def make_depot(
    db: Session, name: str = "Depot", lat: str = "44.400000", lng: str = "26.100000"
) -> Location:
    depot = Location(
        name=name,
        kind=LocationKind.DEPOT,
        address="Depot Street 1",
        lat=Decimal(lat),
        lng=Decimal(lng),
    )
    db.add(depot)
    db.flush()
    return depot


def make_site(db: Session, name: str = "Site") -> Site:
    site = Site(
        name=name,
        address="Site Street 1",
        budget=1000,
        start_date=date(2026, 1, 1),
        end_date=date(2026, 12, 31),
    )
    db.add(site)
    db.flush()
    return site


def make_equipment(db: Session, location: Location | None = None) -> Equipment:
    equipment = Equipment(
        name="Loader",
        type="location-test-loader",
        serial_no=uuid4().hex,
        hourly_cost=50,
        location_id=location.id if location else None,
    )
    db.add(equipment)
    db.flush()
    return equipment


def depot_data(**overrides: object) -> DepotCreate:
    values: dict[str, object] = {
        "name": "West depot",
        "address": "Depot Road 7",
        "lat": Decimal("44.450000"),
        "lng": Decimal("26.000000"),
    }
    values.update(overrides)
    return DepotCreate(**values)


def test_list_locations_puts_depots_first_then_sorts_by_name(db: Session) -> None:
    clear_locations(db)
    site_location = service.sync_site_location(db, make_site(db, "Alpha site"))
    zulu = make_depot(db, "Zulu depot")
    alpha = make_depot(db, "Alpha depot")

    assert [item.id for item in service.list_locations(db)] == [
        alpha.id,
        zulu.id,
        site_location.id,
    ]


def test_list_locations_filters_by_kind(db: Session) -> None:
    clear_locations(db)
    site_location = service.sync_site_location(db, make_site(db))
    depot = make_depot(db)

    assert [item.id for item in service.list_locations(db, LocationKind.DEPOT)] == [depot.id]
    assert [item.id for item in service.list_locations(db, LocationKind.SITE)] == [site_location.id]


def test_list_locations_is_empty_without_locations(db: Session) -> None:
    clear_locations(db)
    assert service.list_locations(db) == []


def test_get_location(db: Session) -> None:
    depot = make_depot(db)

    assert service.get_location(db, depot.id) is depot


def test_get_location_rejects_unknown_id(db: Session) -> None:
    with pytest.raises(NotFoundError, match="Location not found"):
        service.get_location(db, 99999999)


def test_default_depot_is_the_oldest_depot(db: Session) -> None:
    clear_locations(db)
    service.sync_site_location(db, make_site(db))
    first = make_depot(db, "Zulu depot")
    make_depot(db, "Alpha depot")

    assert service.default_depot(db) is first


def test_default_depot_is_none_without_depots(db: Session) -> None:
    clear_locations(db)
    service.sync_site_location(db, make_site(db))

    assert service.default_depot(db) is None


def test_has_equipment(db: Session) -> None:
    busy, empty = make_depot(db, "Busy"), make_depot(db, "Empty")
    make_equipment(db, busy)

    assert service.has_equipment(db, busy.id) is True
    assert service.has_equipment(db, empty.id) is False


def test_create_depot(db: Session) -> None:
    depot = service.create_depot(db, depot_data())

    assert depot.id is not None
    assert depot.kind == LocationKind.DEPOT
    assert depot.site_id is None
    assert (depot.name, depot.address) == ("West depot", "Depot Road 7")
    assert (depot.lat, depot.lng) == (Decimal("44.450000"), Decimal("26.000000"))


@pytest.mark.parametrize(
    "overrides",
    [
        {"name": " "},
        {"address": ""},
        {"lat": Decimal("90.5")},
        {"lng": Decimal("-181")},
        {"lat": None},
        {"lat": Decimal("44.1234567")},
    ],
)
def test_depot_create_rejects_invalid_values(overrides: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        depot_data(**overrides)


def test_update_depot_changes_only_the_given_fields(db: Session) -> None:
    depot = make_depot(db)

    updated = service.update_depot(db, depot.id, DepotUpdate(name="Renamed depot"))

    assert updated.name == "Renamed depot"
    assert updated.address == "Depot Street 1"
    assert updated.lat == Decimal("44.400000")


def test_update_depot_moves_its_coordinates(db: Session) -> None:
    depot = make_depot(db)

    updated = service.update_depot(
        db, depot.id, DepotUpdate(lat=Decimal("45.100000"), lng=Decimal("24.200000"))
    )

    assert (updated.lat, updated.lng) == (Decimal("45.100000"), Decimal("24.200000"))


@pytest.mark.parametrize(
    "changes",
    [{"lat": Decimal("45")}, {"lng": Decimal("24")}, {"name": None}, {"address": None}],
)
def test_depot_update_rejects_partial_coordinates_and_nulls(changes: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        DepotUpdate(**changes)


def test_update_depot_refuses_a_site_location(db: Session) -> None:
    location = service.sync_site_location(db, make_site(db))

    with pytest.raises(ConflictError, match="managed through their site"):
        service.update_depot(db, location.id, DepotUpdate(name="Renamed"))


def test_update_depot_rejects_unknown_id(db: Session) -> None:
    with pytest.raises(NotFoundError):
        service.update_depot(db, 99999999, DepotUpdate(name="Renamed"))


def test_delete_depot(db: Session) -> None:
    depot = make_depot(db)

    service.delete_depot(db, depot.id)

    assert db.get(Location, depot.id) is None


def test_delete_depot_refuses_while_it_holds_machines(db: Session) -> None:
    depot = make_depot(db)
    make_equipment(db, depot)

    with pytest.raises(ConflictError, match="still holds machines"):
        service.delete_depot(db, depot.id)
    assert db.get(Location, depot.id) is not None


def test_delete_depot_refuses_a_site_location(db: Session) -> None:
    location = service.sync_site_location(db, make_site(db))

    with pytest.raises(ConflictError, match="managed through their site"):
        service.delete_depot(db, location.id)


def test_delete_depot_rejects_unknown_id(db: Session) -> None:
    with pytest.raises(NotFoundError):
        service.delete_depot(db, 99999999)


def test_site_location(db: Session) -> None:
    site = make_site(db)
    location = service.sync_site_location(db, site)

    assert service.site_location(db, site.id) is location
    assert service.site_location(db, make_site(db).id) is None


def test_sync_site_location_creates_it_from_the_site(db: Session) -> None:
    site = make_site(db, "Bridge site")

    location = service.sync_site_location(db, site, Decimal("44.430000"), Decimal("26.090000"))

    assert location.kind == LocationKind.SITE
    assert location.site_id == site.id
    assert (location.name, location.address) == ("Bridge site", "Site Street 1")
    assert (location.lat, location.lng) == (Decimal("44.430000"), Decimal("26.090000"))
    assert site.location is location


@pytest.mark.parametrize("with_depot", [True, False])
def test_sync_site_location_leaves_coordinates_unset(db: Session, with_depot: bool) -> None:
    clear_locations(db)
    if with_depot:
        make_depot(db, lat="44.409500", lng="26.201800")

    location = service.sync_site_location(db, make_site(db))

    assert (location.lat, location.lng) == (None, None)


def test_sync_site_location_follows_the_site_and_keeps_its_coordinates(db: Session) -> None:
    site = make_site(db)
    location = service.sync_site_location(db, site, Decimal("44.5"), Decimal("26.5"))
    site.name, site.address = "Renamed site", "New Street 9"

    synced = service.sync_site_location(db, site)

    assert synced is location
    assert (synced.name, synced.address) == ("Renamed site", "New Street 9")
    assert (synced.lat, synced.lng) == (Decimal("44.5"), Decimal("26.5"))


def test_record_position_and_list_latest(db: Session) -> None:
    clear_locations(db)
    depot = make_depot(db, "Depot")
    other = make_depot(db, "Other depot")
    first = make_equipment(db, depot)
    second = make_equipment(db, other)

    p1 = service.record_position(
        db, first.id, PositionCreate(lat=Decimal("44.1"), lng=Decimal("26.1"))
    )
    service.record_position(db, first.id, PositionCreate(lat=Decimal("44.2"), lng=Decimal("26.2")))
    latest_first = service.record_position(
        db, first.id, PositionCreate(lat=Decimal("44.3"), lng=Decimal("26.3"))
    )
    latest_second = service.record_position(
        db, second.id, PositionCreate(lat=Decimal("45.0"), lng=Decimal("25.0"))
    )

    assert p1.id is not None
    latest = service.list_latest_positions(db)
    assert [row.equipment_id for row in latest] == [first.id, second.id]
    by_id = {row.equipment_id: row for row in latest}
    assert by_id[first.id].lat == Decimal("44.300000")
    assert by_id[first.id].lng == Decimal("26.300000")
    assert by_id[first.id].recorded_at == latest_first.recorded_at
    assert by_id[first.id].equipment_name == "Loader"
    assert by_id[first.id].location is not None
    assert by_id[first.id].location.id == depot.id
    assert by_id[second.id].lat == Decimal("45.000000")
    assert by_id[second.id].recorded_at == latest_second.recorded_at


def test_record_position_rejects_unknown_equipment(db: Session) -> None:
    with pytest.raises(NotFoundError, match="Equipment not found"):
        service.record_position(
            db, 99999999, PositionCreate(lat=Decimal("44.1"), lng=Decimal("26.1"))
        )


def _fix(db: Session, equipment: Equipment, recorded_at: datetime) -> None:
    db.add(
        EquipmentPosition(
            equipment_id=equipment.id,
            lat=Decimal("44.4"),
            lng=Decimal("26.1"),
            recorded_at=recorded_at,
        )
    )
    db.flush()


NOW = datetime(2026, 12, 12, 12, 0, tzinfo=UTC)


def test_latest_positions_marks_stale_fixes_offline(db: Session) -> None:
    clear_locations(db)
    depot = make_depot(db)
    fresh = make_equipment(db, depot)
    stale = make_equipment(db, depot)
    _fix(db, fresh, NOW - timedelta(minutes=4, seconds=59))
    _fix(db, stale, NOW - timedelta(minutes=5, seconds=1))

    rows = {row.equipment_id: row for row in service.list_latest_positions(db, now=NOW)}

    assert rows[fresh.id].is_offline is False
    assert rows[stale.id].is_offline is True


def test_latest_positions_filters_by_location(db: Session) -> None:
    clear_locations(db)
    here = make_depot(db, "Here")
    there = make_depot(db, "There")
    mine = make_equipment(db, here)
    other = make_equipment(db, there)
    _fix(db, mine, NOW)
    _fix(db, other, NOW)

    rows = service.list_latest_positions(db, location_id=here.id, now=NOW)

    assert [row.equipment_id for row in rows] == [mine.id]
    assert rows[0].location_id == here.id
    assert rows[0].equipment_type == "location-test-loader"


def test_latest_positions_skips_retired_machines(db: Session) -> None:
    clear_locations(db)
    depot = make_depot(db)
    working = make_equipment(db, depot)
    retired = make_equipment(db, depot)
    retired.status = EquipmentStatus.RETIRED
    _fix(db, working, NOW)
    _fix(db, retired, NOW)

    ids = [row.equipment_id for row in service.list_latest_positions(db, now=NOW)]

    assert working.id in ids
    assert retired.id not in ids


def test_latest_positions_filters_by_equipment(db: Session) -> None:
    clear_locations(db)
    depot = make_depot(db)
    mine = make_equipment(db, depot)
    other = make_equipment(db, depot)
    _fix(db, mine, NOW)
    _fix(db, other, NOW)

    rows = service.list_latest_positions(db, equipment_id=mine.id, now=NOW)

    assert [row.equipment_id for row in rows] == [mine.id]


def test_sync_site_location_clears_the_boundary_when_coordinates_move(db: Session) -> None:
    site = make_site(db)
    location = service.sync_site_location(db, site, Decimal("44.5"), Decimal("26.5"))
    location.boundary = [[26.5, 44.5], [26.6, 44.5], [26.6, 44.6], [26.5, 44.5]]

    service.sync_site_location(db, site, Decimal("45.0"), Decimal("27.0"))

    assert location.boundary is None


def test_sync_site_location_keeps_the_boundary_when_coordinates_stay(db: Session) -> None:
    site = make_site(db)
    location = service.sync_site_location(db, site, Decimal("44.5"), Decimal("26.5"))
    ring = [[26.5, 44.5], [26.6, 44.5], [26.6, 44.6], [26.5, 44.5]]
    location.boundary = ring

    service.sync_site_location(db, site, Decimal("44.500000"), Decimal("26.500000"))
    service.sync_site_location(db, site)

    assert location.boundary == ring


def test_latest_positions_have_a_composite_index() -> None:
    indexes = {
        tuple(str(column) for column in index.expressions): index.name
        for index in EquipmentPosition.__table__.indexes
    }
    assert any(
        "equipment_id" in key[0] and "recorded_at" in key[1] and "id" in key[2]
        for key in indexes
        if len(key) == 3
    ), indexes

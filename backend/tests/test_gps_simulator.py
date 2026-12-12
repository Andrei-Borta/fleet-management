"""The demo GPS simulator drives the seeded fleet through the real API."""

from collections.abc import Callable, Iterator
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import Role
from app.main import app
from app.modules.equipment.models import Equipment, EquipmentStatus
from app.modules.logistics.models import (
    EquipmentPosition,
    Location,
    LocationKind,
    Transfer,
    TransferStatus,
)
from app.modules.logistics.service import list_latest_positions
from scripts.gps_simulator import Simulator
from seed import seed
from seed_geo import SITE_AREAS
from tests.test_seed import inside


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def api(db: Session, auth_headers: Callable[[Role], dict[str, str]]) -> Iterator[TestClient]:
    seed(db, reset=True)
    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(
            app, base_url="http://testserver/api/v1", headers=auth_headers(Role.FLEET_MANAGER)
        ) as client:
            yield client
    finally:
        app.dependency_overrides.clear()


def fixes(db: Session) -> int:
    return db.scalar(select(func.count()).select_from(EquipmentPosition)) or 0


def make(api: TestClient, clock: FakeClock) -> Simulator:
    simulator = Simulator(api, broken={"DEMO-BHL-01"}, speed=1.0, clock=clock)
    simulator.refresh()
    return simulator


def test_tick_posts_a_fix_for_every_live_machine_except_broken(
    api: TestClient, db: Session
) -> None:
    simulator = make(api, FakeClock())
    before = fixes(db)

    result = simulator.tick()

    working = db.scalar(
        select(func.count())
        .select_from(Equipment)
        .where(Equipment.status != EquipmentStatus.RETIRED)
    )
    assert fixes(db) - before == working - 1
    assert result.offline == 1
    assert result.moved == working - 1


def test_fixes_stay_inside_each_site_area(api: TestClient, db: Session) -> None:
    clock = FakeClock()
    simulator = make(api, clock)

    for _ in range(3):
        simulator.tick()
        clock.now += 5

    sites = db.scalars(select(Location).where(Location.kind == LocationKind.SITE)).all()
    for site in sites:
        for row in list_latest_positions(db, location_id=site.id):
            assert inside((float(row.lng), float(row.lat)), SITE_AREAS[site.name]), site.name


def test_runner_completes_transfer_once(api: TestClient, db: Session) -> None:
    clock = FakeClock()
    simulator = make(api, clock)
    transfer = db.scalars(
        select(Transfer)
        .where(Transfer.status == TransferStatus.APPROVED)
        .order_by(Transfer.transfer_date)
    ).first()
    assert transfer is not None

    first = simulator.tick()
    assert first.driving == 1
    clock.now += 3 * 3600
    arrived = simulator.tick()
    again = simulator.tick()

    db.refresh(transfer)
    assert arrived.completed == [transfer.id]
    assert again.completed == []
    assert transfer.status == TransferStatus.COMPLETED
    assert db.get(Equipment, transfer.equipment_id).location_id == transfer.to_location_id


def test_depot_machines_stay_in_their_bays(api: TestClient, db: Session) -> None:
    depot = db.scalars(select(Location).where(Location.kind == LocationKind.DEPOT)).one()
    driving = {
        t.equipment_id
        for t in db.scalars(select(Transfer).where(Transfer.status == TransferStatus.APPROVED))
    }
    seeded = {
        row.equipment_id: (row.lng, row.lat)
        for row in list_latest_positions(db, location_id=depot.id)
        if row.equipment_id not in driving
    }
    simulator = make(api, FakeClock())

    simulator.tick()

    after = {
        row.equipment_id: (row.lng, row.lat)
        for row in list_latest_positions(db, location_id=depot.id)
        if row.equipment_id not in driving
    }
    assert after == seeded
    assert all(isinstance(lng, Decimal) for lng, _ in after.values())


def test_parked_machines_keep_their_bay_when_another_leaves(api: TestClient) -> None:
    simulator = make(api, FakeClock())
    before = dict(simulator.bays)
    leaving = min(before)

    simulator.machines = [m for m in simulator.machines if m["id"] != leaving]
    simulator._assign_bays()

    assert leaving not in simulator.bays
    assert all(simulator.bays[m] == before[m] for m in simulator.bays)

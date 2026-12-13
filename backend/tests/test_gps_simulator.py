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


class FlakyClient:
    """Wraps the test client and fails chosen requests, like a real network sometimes does."""

    def __init__(self, client: TestClient, fail: Callable[[str, str], int | None]) -> None:
        self.client = client
        self.fail = fail
        self.headers = client.headers

    def _send(self, method: str, path: str, **kwargs):
        status = self.fail(method, path)
        if status is not None:
            import httpx

            return httpx.Response(status, request=httpx.Request(method, f"http://x/{path}"))
        return getattr(self.client, method.lower())(path, **kwargs)

    def get(self, path: str, **kwargs):
        return self._send("GET", path, **kwargs)

    def post(self, path: str, **kwargs):
        return self._send("POST", path, **kwargs)


def todays_transfer(db: Session) -> Transfer:
    return db.scalars(
        select(Transfer)
        .where(Transfer.status == TransferStatus.APPROVED)
        .order_by(Transfer.transfer_date)
    ).first()


def test_transfer_to_a_place_without_coordinates_is_not_driven(
    api: TestClient, db: Session
) -> None:
    yard = Location(name="Overflow yard", kind=LocationKind.DEPOT, address="Unknown")
    db.add(yard)
    db.flush()
    transfer = todays_transfer(db)
    transfer.to_location_id = yard.id
    db.flush()
    simulator = make(api, FakeClock())

    result = simulator.tick()

    assert result.driving == 0
    assert transfer.equipment_id not in simulator.drives


def test_one_failing_machine_does_not_stop_the_others(api: TestClient, db: Session) -> None:
    first = db.scalar(select(func.min(Equipment.id)))
    failing = FlakyClient(
        api,
        lambda method, path: 500
        if method == "POST" and path == f"equipment/{first}/positions"
        else None,
    )
    simulator = Simulator(failing, broken={"DEMO-BHL-01"}, clock=FakeClock())
    before = fixes(db)

    result = simulator.tick()

    working = db.scalar(
        select(func.count())
        .select_from(Equipment)
        .where(Equipment.status != EquipmentStatus.RETIRED)
    )
    assert fixes(db) - before == working - 2
    assert result.moved == working - 2
    assert result.failed == 1


def test_cancelled_transfer_stops_driving(api: TestClient, db: Session) -> None:
    clock = FakeClock()
    simulator = make(api, clock)
    transfer = todays_transfer(db)
    origin = transfer.equipment.location_id
    assert simulator.tick().driving == 1

    transfer.status = TransferStatus.CANCELLED
    db.flush()
    clock.now += 3 * 3600
    result = simulator.tick()

    assert result.driving == 0
    assert result.completed == []
    assert transfer.equipment_id not in simulator.drives
    machine = next(m for m in simulator.machines if m["id"] == transfer.equipment_id)
    assert machine["location_id"] == origin


def test_expired_session_signs_in_again(api: TestClient, db: Session) -> None:
    expired = {"yes": True}

    def fail(method: str, path: str) -> int | None:
        return 401 if expired["yes"] else None

    signed_in = []

    def sign_in() -> None:
        signed_in.append(1)
        expired["yes"] = False

    simulator = Simulator(FlakyClient(api, fail), broken=set(), clock=FakeClock(), sign_in=sign_in)

    result = simulator.tick()

    assert signed_in == [1]
    assert result.moved > 0


def test_password_comes_from_the_flag_then_the_environment_then_the_seed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from scripts.gps_simulator import resolve_password
    from seed import DEMO_PASSWORD

    monkeypatch.delenv("SIMULATOR_PASSWORD", raising=False)
    assert resolve_password(None) == DEMO_PASSWORD
    monkeypatch.setenv("SIMULATOR_PASSWORD", "from-env")
    assert resolve_password(None) == "from-env"
    assert resolve_password("from-flag") == "from-flag"


def test_ticks_keep_a_steady_rhythm() -> None:
    from scripts.gps_simulator import pause_after

    # A tick that took 2 s leaves 3 s of a 5 s interval; one that overran leaves none.
    assert pause_after(5.0, started=100.0, now=102.0) == pytest.approx(3.0)
    assert pause_after(5.0, started=100.0, now=106.5) == 0.0

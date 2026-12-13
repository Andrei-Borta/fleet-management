"""HTTP contract for locations: depots CRUD and the read-only site locations."""

from collections.abc import Callable
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.deps import Role
from app.modules.logistics.schemas import PositionCreate
from app.modules.logistics.service import record_position, sync_site_location
from tests.modules.test_locations_service import make_depot, make_equipment, make_site

URL = "/api/v1/locations"


@pytest.fixture
def depot_payload() -> dict[str, object]:
    return {
        "name": "West depot",
        "address": "Depot Road 7",
        "lat": 44.45,
        "lng": 26.0,
    }


def test_depot_crud_http(client: TestClient, depot_payload: dict[str, object]) -> None:
    response = client.post(URL, json=depot_payload)
    assert response.status_code == 201
    depot = response.json()
    assert depot == {
        "id": depot["id"],
        "name": "West depot",
        "kind": "depot",
        "site_id": None,
        "address": "Depot Road 7",
        "lat": 44.45,
        "lng": 26.0,
        "boundary": None,
    }
    assert client.get(f"{URL}/{depot['id']}").json() == depot
    assert depot in client.get(URL).json()

    response = client.patch(f"{URL}/{depot['id']}", json={"name": "East depot"})
    assert response.status_code == 200
    assert response.json()["name"] == "East depot"
    assert response.json()["lat"] == 44.45

    response = client.delete(f"{URL}/{depot['id']}")
    assert response.status_code == 204
    assert not response.content
    assert client.get(f"{URL}/{depot['id']}").status_code == 404


def test_list_filters_by_kind_http(client: TestClient, db: Session) -> None:
    depot = make_depot(db)
    site_location = sync_site_location(db, make_site(db))

    depots = client.get(URL, params={"kind": "depot"}).json()
    sites = client.get(URL, params={"kind": "site"}).json()

    assert depot.id in [item["id"] for item in depots]
    assert all(item["kind"] == "depot" for item in depots)
    assert site_location.id in [item["id"] for item in sites]
    assert all(item["kind"] == "site" for item in sites)
    assert client.get(URL, params={"kind": "warehouse"}).status_code == 422


def test_site_location_is_listed_but_read_only_http(client: TestClient, db: Session) -> None:
    site = make_site(db)
    location = sync_site_location(db, site)

    body = client.get(f"{URL}/{location.id}").json()
    assert body["kind"] == "site"
    assert body["site_id"] == site.id

    for response in (
        client.patch(f"{URL}/{location.id}", json={"name": "Renamed"}),
        client.delete(f"{URL}/{location.id}"),
    ):
        assert response.status_code == 409
        assert response.json() == {"detail": "Site locations are managed through their site"}


def test_delete_depot_with_machines_returns_409(client: TestClient, db: Session) -> None:
    depot = make_depot(db)
    make_equipment(db, depot)

    response = client.delete(f"{URL}/{depot.id}")

    assert response.status_code == 409
    assert "still holds machines" in response.json()["detail"]


@pytest.mark.parametrize(
    "changes",
    [
        {"name": ""},
        {"address": None},
        {"lat": 91},
        {"lng": -180.5},
        {"lat": None, "lng": None},
    ],
)
def test_invalid_depot_create_returns_422(
    client: TestClient, depot_payload: dict[str, object], changes: dict[str, object]
) -> None:
    assert client.post(URL, json={**depot_payload, **changes}).status_code == 422


@pytest.mark.parametrize("changes", [{"lat": 45}, {"name": None}, {"lng": 200, "lat": 45}])
def test_invalid_depot_patch_returns_422(
    client: TestClient, db: Session, changes: dict[str, object]
) -> None:
    depot = make_depot(db)

    assert client.patch(f"{URL}/{depot.id}", json=changes).status_code == 422


@pytest.mark.parametrize(
    ("method", "body"), [("GET", None), ("PATCH", {"name": "Renamed"}), ("DELETE", None)]
)
def test_unknown_location_returns_404(
    client: TestClient, method: str, body: dict[str, object] | None
) -> None:
    response = client.request(method, f"{URL}/99999999", json=body)

    assert response.status_code == 404
    assert response.json() == {"detail": "Location not found"}


def test_only_the_fleet_manager_changes_depots(
    client: TestClient,
    auth_headers: Callable[[Role], dict[str, str]],
    depot_payload: dict[str, object],
) -> None:
    site_manager = auth_headers(Role.SITE_MANAGER)

    assert client.get(URL, headers=site_manager).status_code == 200
    assert client.post(URL, json=depot_payload, headers=site_manager).status_code == 403


def test_record_position_and_latest_http(client: TestClient, db: Session) -> None:
    depot = make_depot(db, "Depot GPS")
    equipment = make_equipment(db, depot)
    other = make_equipment(db, depot)

    response = client.post(
        f"/api/v1/equipment/{equipment.id}/positions",
        json={"lat": 44.42, "lng": 26.12},
    )
    assert response.status_code == 201
    body = response.json()
    assert body["equipment_id"] == equipment.id
    assert body["lat"] == 44.42
    assert body["lng"] == 26.12
    assert "recorded_at" in body

    record_position(db, equipment.id, PositionCreate(lat=Decimal("44.43"), lng=Decimal("26.13")))
    record_position(db, other.id, PositionCreate(lat=Decimal("45.0"), lng=Decimal("25.0")))

    response = client.get("/api/v1/logistics/positions/latest")
    assert response.status_code == 200
    rows = response.json()
    ids = [row["equipment_id"] for row in rows]
    assert equipment.id in ids and other.id in ids
    row = next(item for item in rows if item["equipment_id"] == equipment.id)
    assert row["equipment_name"] == "Loader"
    assert row["equipment_status"] == "available"
    assert row["location"]["id"] == depot.id
    assert row["lat"] == 44.43
    assert row["lng"] == 26.13


def test_record_position_rejects_unknown_equipment_http(client: TestClient) -> None:
    response = client.post("/api/v1/equipment/99999999/positions", json={"lat": 44.4, "lng": 26.1})
    assert response.status_code == 404
    assert response.json() == {"detail": "Equipment not found"}


def test_record_position_validates_coordinates_http(client: TestClient, db: Session) -> None:
    depot = make_depot(db)
    equipment = make_equipment(db, depot)
    assert (
        client.post(
            f"/api/v1/equipment/{equipment.id}/positions", json={"lat": 91, "lng": 26.1}
        ).status_code
        == 422
    )


RING = [[26.08, 44.43], [26.09, 44.43], [26.09, 44.44], [26.08, 44.44], [26.08, 44.43]]


def test_get_location_returns_boundary(client: TestClient, db: Session) -> None:
    depot = make_depot(db)
    depot.boundary = RING
    db.flush()

    response = client.get(f"{URL}/{depot.id}")

    assert response.status_code == 200
    assert response.json()["boundary"] == RING


def test_latest_positions_location_filter_api(client: TestClient, db: Session) -> None:
    here = make_depot(db, "Here")
    there = make_depot(db, "There")
    mine = make_equipment(db, here)
    other = make_equipment(db, there)
    for machine in (mine, other):
        record_position(db, machine.id, PositionCreate(lat=Decimal("44.4"), lng=Decimal("26.1")))

    response = client.get(f"/api/v1/logistics/positions/latest?location_id={here.id}")

    assert response.status_code == 200
    rows = response.json()
    assert [row["equipment_id"] for row in rows] == [mine.id]
    assert rows[0]["is_offline"] is False
    assert rows[0]["location_id"] == here.id


def test_latest_positions_equipment_filter_api(client: TestClient, db: Session) -> None:
    depot = make_depot(db, "Depot")
    mine = make_equipment(db, depot)
    other = make_equipment(db, depot)
    for machine in (mine, other):
        record_position(db, machine.id, PositionCreate(lat=Decimal("44.4"), lng=Decimal("26.1")))

    response = client.get(f"/api/v1/logistics/positions/latest?equipment_id={mine.id}")

    assert response.status_code == 200
    assert [row["equipment_id"] for row in response.json()] == [mine.id]

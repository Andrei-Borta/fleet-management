"""HTTP contract for site CRUD."""

from collections.abc import Callable, Iterator
from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import Role
from app.main import app
from app.modules.equipment.models import Equipment
from app.modules.logistics.models import Location
from app.modules.reservations.models import Reservation, ReservationStatus
from tests.modules.test_locations_service import make_equipment


@pytest.fixture
def sites_client(
    db: Session, auth_headers: Callable[[Role], dict[str, str]]
) -> Iterator[TestClient]:
    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app, headers=auth_headers(Role.FLEET_MANAGER)) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.fixture
def payload() -> dict[str, object]:
    return {
        "name": "North site",
        "address": "Main Street",
        "budget": 1200.5,
        "start_date": "2026-01-01",
        "end_date": "2026-12-31",
    }


def test_site_crud_http(sites_client: TestClient, payload: dict[str, object]) -> None:
    response = sites_client.post("/api/v1/sites", json=payload)
    assert response.status_code == 201
    site = response.json()
    assert site["budget"] == 1200.5
    assert site["archived"] is False
    assert isinstance(site["budget"], int | float)
    site_id = site["id"]
    assert sites_client.get(f"/api/v1/sites/{site_id}").json() == site
    assert site in sites_client.get("/api/v1/sites").json()
    response = sites_client.patch(f"/api/v1/sites/{site_id}", json={"name": "South"})
    assert response.status_code == 200
    assert response.json()["name"] == "South"
    response = sites_client.delete(f"/api/v1/sites/{site_id}")
    assert response.status_code == 204
    assert not response.content
    assert sites_client.get(f"/api/v1/sites/{site_id}").json()["archived"] is True
    assert site_id not in [s["id"] for s in sites_client.get("/api/v1/sites").json()]
    listed = sites_client.get("/api/v1/sites", params={"include_archived": True}).json()
    assert site_id in [s["id"] for s in listed]


@pytest.mark.parametrize(
    "changes",
    [
        {"budget": -1},
        {"start_date": "2027-01-01"},
        {"name": ""},
        {"budget": None},
        {"budget": 1.234},
    ],
)
def test_invalid_create_returns_422(
    sites_client: TestClient, payload: dict[str, object], changes: dict[str, object]
) -> None:
    assert sites_client.post("/api/v1/sites", json={**payload, **changes}).status_code == 422


def test_invalid_patch_and_missing_site(
    sites_client: TestClient, payload: dict[str, object]
) -> None:
    site_id = sites_client.post("/api/v1/sites", json=payload).json()["id"]
    response = sites_client.patch(f"/api/v1/sites/{site_id}", json={"end_date": "2025-01-01"})
    assert response.status_code == 422
    assert response.json() == {"detail": "end_date must not be before start_date"}
    assert sites_client.patch(f"/api/v1/sites/{site_id}", json={"name": None}).status_code == 422
    assert sites_client.patch("/api/v1/sites/99999999", json={"name": "New"}).status_code == 404
    assert sites_client.delete("/api/v1/sites/99999999").status_code == 404


def test_delete_with_an_upcoming_reservation_returns_409(
    sites_client: TestClient, db: Session, payload: dict[str, object]
) -> None:
    site_id = sites_client.post("/api/v1/sites", json=payload).json()["id"]
    equipment = Equipment(name="Loader", type="loader", serial_no="api-site", hourly_cost=10)
    db.add(equipment)
    db.flush()
    db.add(
        Reservation(
            equipment_id=equipment.id,
            site_id=site_id,
            start_date=date(2099, 1, 1),
            end_date=date(2099, 1, 2),
            status=ReservationStatus.APPROVED,
            requested_by_role="site_manager",
        )
    )
    db.commit()
    response = sites_client.delete(f"/api/v1/sites/{site_id}")
    assert response.status_code == 409
    assert sites_client.get(f"/api/v1/sites/{site_id}").json()["archived"] is False


def test_patch_dates_conflicting_with_reservation_returns_409(
    sites_client: TestClient, db: Session, payload: dict[str, object]
) -> None:
    site_id = sites_client.post("/api/v1/sites", json=payload).json()["id"]
    equipment = Equipment(name="Loader", type="loader", serial_no="api-dates", hourly_cost=10)
    db.add(equipment)
    db.flush()
    db.add(
        Reservation(
            equipment_id=equipment.id,
            site_id=site_id,
            start_date=date(2026, 5, 10),
            end_date=date(2026, 5, 20),
            status=ReservationStatus.APPROVED,
            requested_by_role="site_manager",
        )
    )
    db.commit()
    response = sites_client.patch(f"/api/v1/sites/{site_id}", json={"end_date": "2026-05-19"})
    assert response.status_code == 409
    assert response.json() == {"detail": "Site dates must include all approved reservations"}
    assert sites_client.get(f"/api/v1/sites/{site_id}").json()["end_date"] == "2026-12-31"


def test_site_coordinates_http(sites_client: TestClient, payload: dict[str, object]) -> None:
    response = sites_client.post("/api/v1/sites", json={**payload, "lat": 44.43, "lng": 26.09})
    assert response.status_code == 201
    site = response.json()
    assert (site["lat"], site["lng"]) == (44.43, 26.09)
    assert site["location_id"] is not None

    response = sites_client.patch(f"/api/v1/sites/{site['id']}", json={"lat": 45.5, "lng": 25.25})
    assert response.status_code == 200
    assert (response.json()["lat"], response.json()["lng"]) == (45.5, 25.25)

    location = sites_client.get(f"/api/v1/locations/{site['location_id']}").json()
    assert location["site_id"] == site["id"]
    assert (location["lat"], location["lng"]) == (45.5, 25.25)


@pytest.mark.parametrize("coordinates", [{"lat": 44.4}, {"lng": 26.1}, {"lat": 95, "lng": 26}])
def test_invalid_site_coordinates_return_422(
    sites_client: TestClient, payload: dict[str, object], coordinates: dict[str, object]
) -> None:
    assert sites_client.post("/api/v1/sites", json={**payload, **coordinates}).status_code == 422


def test_delete_site_with_machines_returns_409(
    sites_client: TestClient, db: Session, payload: dict[str, object]
) -> None:
    site = sites_client.post("/api/v1/sites", json=payload).json()
    make_equipment(db, db.get(Location, site["location_id"]))

    response = sites_client.delete(f"/api/v1/sites/{site['id']}")

    assert response.status_code == 409
    assert response.json() == {
        "detail": "Cannot archive a site where machines are located; move them first"
    }


def test_get_site_returns_its_boundary(
    sites_client: TestClient, payload: dict[str, object], db: Session
) -> None:
    site = sites_client.post("/api/v1/sites", json={**payload, "lat": 44.43, "lng": 26.09}).json()
    assert site["boundary"] is None
    ring = [[26.08, 44.43], [26.09, 44.43], [26.09, 44.44], [26.08, 44.43]]
    db.get(Location, site["location_id"]).boundary = ring
    db.flush()

    response = sites_client.get(f"/api/v1/sites/{site['id']}")

    assert response.json()["boundary"] == ring

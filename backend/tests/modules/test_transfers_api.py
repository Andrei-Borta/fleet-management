"""HTTP contract for transfers: request, decide, complete, cancel and list."""

from collections.abc import Callable
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.deps import Role
from app.modules.equipment.models import Equipment, EquipmentStatus
from app.modules.logistics.models import Location
from app.modules.logistics.service import sync_site_location
from tests.modules.test_locations_service import make_depot, make_equipment, make_site
from tests.modules.test_transfers_service import DAY, book

URL = "/api/v1/transfers"


@pytest.fixture
def places(db: Session) -> tuple[Location, Location]:
    depot = make_depot(db, "API depot")
    return depot, sync_site_location(db, make_site(db, "API site"))


@pytest.fixture
def machine(db: Session, places: tuple[Location, Location]) -> Equipment:
    return make_equipment(db, places[0])


def body(machine: Equipment, destination: Location, day: date = DAY) -> dict[str, object]:
    return {
        "equipment_id": machine.id,
        "to_location_id": destination.id,
        "transfer_date": day.isoformat(),
        "note": "Needed for the foundations",
    }


def test_transfer_lifecycle_http(
    client: TestClient,
    db: Session,
    auth_headers: Callable[[Role], dict[str, str]],
    machine: Equipment,
    places: tuple[Location, Location],
) -> None:
    depot, site = places

    response = client.post(URL, json=body(machine, site), headers=auth_headers(Role.SITE_MANAGER))
    assert response.status_code == 201
    transfer = response.json()
    assert transfer["status"] == "requested"
    assert transfer["equipment"] == {"id": machine.id, "name": "Loader", "type": machine.type}
    assert transfer["from_location"] == {"id": depot.id, "name": "API depot", "kind": "depot"}
    assert transfer["to_location"] == {"id": site.id, "name": "API site", "kind": "site"}
    assert transfer["transfer_date"] == DAY.isoformat()
    assert transfer["requested_by"]["role"] == "site_manager"
    assert transfer["requested_by_role"] == "site_manager"
    assert transfer["note"] == "Needed for the foundations"
    assert transfer["completed_at"] is None
    assert client.get(f"{URL}/{transfer['id']}").json() == transfer

    approved = client.post(f"{URL}/{transfer['id']}/approve")
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"

    completed = client.post(f"{URL}/{transfer['id']}/complete")
    assert completed.status_code == 200
    assert completed.json()["status"] == "completed"
    assert completed.json()["completed_at"] is not None

    equipment = client.get(f"/api/v1/equipment/{machine.id}").json()
    assert equipment["location"] == {"id": site.id, "name": "API site", "kind": "site"}


def test_reject_and_cancel_http(
    client: TestClient, db: Session, places: tuple[Location, Location]
) -> None:
    depot, site = places
    first, second = make_equipment(db, depot), make_equipment(db, depot)
    rejected = client.post(URL, json=body(first, site)).json()
    cancelled = client.post(URL, json=body(second, site)).json()

    assert client.post(f"{URL}/{rejected['id']}/reject").json()["status"] == "rejected"
    assert client.post(f"{URL}/{cancelled['id']}/cancel").json()["status"] == "cancelled"


def test_list_filters_http(
    client: TestClient, db: Session, places: tuple[Location, Location]
) -> None:
    depot, site = places
    first, second = make_equipment(db, depot), make_equipment(db, depot)
    kept = client.post(URL, json=body(first, site)).json()
    other = client.post(URL, json=body(second, site)).json()
    client.post(f"{URL}/{other['id']}/approve")

    by_machine = client.get(URL, params={"equipment_id": first.id}).json()
    approved = client.get(URL, params={"status": "approved"}).json()

    assert [item["id"] for item in by_machine] == [kept["id"]]
    assert other["id"] in [item["id"] for item in approved]
    assert kept["id"] not in [item["id"] for item in approved]
    assert client.get(URL, params={"status": "lost"}).status_code == 422


def test_conflicts_return_409_with_a_readable_detail(
    client: TestClient, db: Session, machine: Equipment, places: tuple[Location, Location]
) -> None:
    depot, site = places

    same_place = client.post(URL, json=body(machine, depot))
    assert same_place.status_code == 409
    assert same_place.json() == {"detail": "Equipment is already at this location"}

    book(db, machine, sync_site_location(db, make_site(db, "Busy site")))
    booked = client.post(URL, json=body(machine, site))
    assert booked.status_code == 409
    assert booked.json() == {"detail": f"Equipment is booked at Busy site on {DAY:%d %b %Y}"}


def test_approving_a_defective_machine_returns_409(
    client: TestClient, db: Session, machine: Equipment, places: tuple[Location, Location]
) -> None:
    transfer = client.post(URL, json=body(machine, places[1])).json()
    machine.status = EquipmentStatus.DEFECTIVE
    db.flush()

    response = client.post(f"{URL}/{transfer['id']}/approve")

    assert response.status_code == 409
    assert response.json() == {"detail": "Equipment is defective and cannot be transferred"}


def test_completing_a_requested_transfer_returns_409(
    client: TestClient, machine: Equipment, places: tuple[Location, Location]
) -> None:
    transfer = client.post(URL, json=body(machine, places[1])).json()

    response = client.post(f"{URL}/{transfer['id']}/complete")

    assert response.status_code == 409
    assert response.json() == {"detail": "Only approved transfers can be completed"}


@pytest.mark.parametrize(
    "changes",
    [
        {"transfer_date": "not-a-date"},
        {"transfer_date": None},
        {"equipment_id": None},
        {"to_location_id": "x"},
        {"note": "x" * 1001},
    ],
)
def test_invalid_request_returns_422(
    client: TestClient,
    machine: Equipment,
    places: tuple[Location, Location],
    changes: dict[str, object],
) -> None:
    assert client.post(URL, json={**body(machine, places[1]), **changes}).status_code == 422


def test_past_date_returns_422(
    client: TestClient, machine: Equipment, places: tuple[Location, Location]
) -> None:
    yesterday = date.today() - timedelta(days=1)

    response = client.post(URL, json=body(machine, places[1], yesterday))

    assert response.status_code == 422
    assert response.json() == {"detail": "transfer_date must not be in the past"}


def test_unknown_references_return_404(
    client: TestClient, machine: Equipment, places: tuple[Location, Location]
) -> None:
    unknown_machine = {**body(machine, places[1]), "equipment_id": 99999999}
    unknown_place = {**body(machine, places[1]), "to_location_id": 99999999}

    assert client.post(URL, json=unknown_machine).json() == {"detail": "Equipment not found"}
    assert client.post(URL, json=unknown_place).json() == {"detail": "Location not found"}


@pytest.mark.parametrize("action", ["", "/approve", "/reject", "/complete", "/cancel"])
def test_unknown_transfer_returns_404(client: TestClient, action: str) -> None:
    method = "GET" if not action else "POST"

    response = client.request(method, f"{URL}/99999999{action}")

    assert response.status_code == 404
    assert response.json() == {"detail": "Transfer not found"}


def test_site_manager_requests_but_cannot_decide(
    client: TestClient,
    auth_headers: Callable[[Role], dict[str, str]],
    machine: Equipment,
    places: tuple[Location, Location],
) -> None:
    site_manager = auth_headers(Role.SITE_MANAGER)
    transfer = client.post(URL, json=body(machine, places[1]), headers=site_manager).json()

    for action in ("approve", "reject", "complete", "cancel"):
        response = client.post(f"{URL}/{transfer['id']}/{action}", headers=site_manager)
        assert response.status_code == 403
    assert (
        client.post(
            URL, json=body(machine, places[1]), headers=auth_headers(Role.MECHANIC)
        ).status_code
        == 403
    )


def test_approved_transfer_appears_on_the_calendar_http(
    client: TestClient, machine: Equipment, places: tuple[Location, Location]
) -> None:
    transfer = client.post(URL, json=body(machine, places[1])).json()
    client.post(f"{URL}/{transfer['id']}/approve")

    events = client.get(
        "/api/v1/reservations/calendar",
        params={"from": DAY.isoformat(), "to": DAY.isoformat(), "equipment_id": machine.id},
    ).json()

    assert [(event["type"], event["id"], event["site"]["name"]) for event in events] == [
        ("transfer", transfer["id"], "API site")
    ]


def test_site_with_an_open_transfer_cannot_be_archived_http(
    client: TestClient, machine: Equipment, places: tuple[Location, Location]
) -> None:
    depot, site = places
    transfer = client.post(URL, json=body(machine, site)).json()

    response = client.delete(f"/api/v1/sites/{site.site_id}")

    assert response.status_code == 409
    assert response.json() == {
        "detail": "Cannot archive a site with requested or approved transfers"
    }
    client.post(f"{URL}/{transfer['id']}/cancel")
    assert client.delete(f"/api/v1/sites/{site.site_id}").status_code == 204
    response = client.post(URL, json=body(machine, site))
    assert response.status_code == 409
    assert response.json() == {"detail": "Destination site is archived"}


def test_depot_with_transfer_history_cannot_be_deleted_http(
    client: TestClient, db: Session, machine: Equipment, places: tuple[Location, Location]
) -> None:
    depot, site = places
    transfer = client.post(URL, json=body(machine, site)).json()
    client.post(f"{URL}/{transfer['id']}/approve")
    client.post(f"{URL}/{transfer['id']}/complete")

    response = client.delete(f"/api/v1/locations/{depot.id}")

    assert response.status_code == 409
    assert response.json() == {"detail": "Cannot delete a depot with transfer history"}

"""Authorization matrix for every protected API route."""

from collections.abc import Callable
from datetime import date
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import Role
from app.main import app
from app.modules.equipment.models import Equipment
from app.modules.logistics.models import Location, LocationKind, Transfer, TransferStatus
from app.modules.maintenance.models import (
    InterventionKind,
    InterventionStatus,
    ServiceIntervention,
)
from app.modules.notifications.models import Notification
from app.modules.reservations.models import Reservation, ReservationStatus
from app.modules.sites.models import Site
from app.modules.users.models import User

FLEET = Role.FLEET_MANAGER
SITE = Role.SITE_MANAGER
MECHANIC = Role.MECHANIC
OPERATOR = Role.OPERATOR
ALL = set(Role)

# Paths use a shared sentinel ID; request_for_route substitutes IDs for existing test data.
ROUTES = [
    ("GET", "/auth/me", ALL, {}),
    ("GET", "/users", {FLEET}, {}),
    ("POST", "/users", {FLEET}, {}),
    ("PATCH", "/users/99999999", {FLEET}, {}),
    ("GET", "/equipment", ALL, {}),
    ("GET", "/equipment/99999999", ALL, {}),
    ("POST", "/equipment", {FLEET}, {}),
    ("PATCH", "/equipment/99999999", {FLEET}, {}),
    ("DELETE", "/equipment/99999999", {FLEET}, {}),
    ("POST", "/equipment/99999999/positions", ALL, {}),
    ("GET", "/sites", ALL, {}),
    ("GET", "/sites/99999999", ALL, {}),
    ("POST", "/sites", {FLEET}, {}),
    ("PATCH", "/sites/99999999", {FLEET}, {}),
    ("DELETE", "/sites/99999999", {FLEET}, {}),
    ("GET", "/locations", ALL, {}),
    ("GET", "/locations/99999999", ALL, {}),
    ("POST", "/locations", {FLEET}, {}),
    ("PATCH", "/locations/99999999", {FLEET}, {}),
    ("DELETE", "/locations/99999999", {FLEET}, {}),
    ("GET", "/transfers", ALL, {}),
    ("GET", "/transfers/99999999", ALL, {}),
    ("POST", "/transfers", {FLEET, SITE}, {}),
    ("POST", "/transfers/99999999/approve", {FLEET}, {}),
    ("POST", "/transfers/99999999/reject", {FLEET}, {}),
    ("POST", "/transfers/99999999/complete", {FLEET}, {}),
    ("POST", "/transfers/99999999/cancel", {FLEET}, {}),
    ("GET", "/logistics/positions/latest", ALL, {}),
    ("GET", "/reservations", ALL, {}),
    ("GET", "/reservations/calendar", ALL, {"from": "2099-05-01", "to": "2099-05-02"}),
    ("GET", "/reservations/alternatives", ALL, {}),
    ("POST", "/reservations", {FLEET, SITE}, {}),
    ("POST", "/reservations/99999999/approve", {FLEET}, {}),
    ("POST", "/reservations/99999999/reject", {FLEET}, {}),
    ("POST", "/reservations/99999999/cancel", {FLEET, SITE}, {}),
    ("GET", "/maintenance/due", ALL, {}),
    ("GET", "/maintenance/defects", ALL, {}),
    ("POST", "/maintenance/defects", ALL, {}),
    ("POST", "/maintenance/defects/99999999/resolve", {FLEET, MECHANIC}, {}),
    ("GET", "/maintenance/interventions", ALL, {}),
    ("GET", "/maintenance/interventions/99999999", ALL, {}),
    ("POST", "/maintenance/interventions", {FLEET, MECHANIC}, {}),
    ("PATCH", "/maintenance/interventions/99999999", {FLEET, MECHANIC}, {}),
    ("POST", "/maintenance/interventions/99999999/parts", {FLEET, MECHANIC}, {}),
    ("GET", "/operations/usage", ALL, {}),
    ("GET", "/operations/checklists", ALL, {}),
    ("POST", "/operations/usage", {FLEET, OPERATOR}, {}),
    ("POST", "/operations/checklists", {FLEET, OPERATOR}, {}),
    ("GET", "/dashboard/fleet", ALL, {"from": "2099-05-01", "to": "2099-05-02"}),
    ("GET", "/dashboard/costs", ALL, {}),
    ("GET", "/recommendations/maintenance", ALL, {}),
    ("GET", "/notifications", ALL, {}),
    ("POST", "/notifications/read-all", ALL, {}),
    ("POST", "/notifications/99999999/read", ALL, {}),
]


def seed_resources(db: Session, role: Role) -> dict[str, int]:
    equipment = Equipment(
        name="Permission test equipment",
        type="loader",
        serial_no=f"permission-{uuid4().hex}",
        hourly_cost=10,
        service_interval_days=180,
        service_interval_hours=250,
        last_service_hours=0,
    )
    deletable_equipment = Equipment(
        name="Equipment to delete",
        type="loader",
        serial_no=f"permission-delete-{uuid4().hex}",
        hourly_cost=10,
        service_interval_days=180,
        service_interval_hours=250,
        last_service_hours=0,
    )
    reservation_equipment = Equipment(
        name="Reservation test equipment",
        type="loader",
        serial_no=f"permission-reservation-{uuid4().hex}",
        hourly_cost=10,
        service_interval_days=180,
        service_interval_hours=250,
        last_service_hours=0,
    )
    site = Site(
        name="Permission test site",
        address="Test address",
        budget=1000,
        start_date=date(2099, 1, 1),
        end_date=date(2099, 12, 31),
    )
    deletable_site = Site(
        name="Site to delete",
        address="Test address",
        budget=1000,
        start_date=date(2099, 1, 1),
        end_date=date(2099, 12, 31),
    )
    depot = Location(name="Permission test depot", kind=LocationKind.DEPOT, address="Test address")
    deletable_depot = Location(
        name="Depot to delete", kind=LocationKind.DEPOT, address="Test address"
    )
    db.add_all(
        [
            equipment,
            deletable_equipment,
            reservation_equipment,
            site,
            deletable_site,
            depot,
            deletable_depot,
        ]
    )
    db.flush()

    reservation = Reservation(
        equipment_id=equipment.id,
        site_id=site.id,
        start_date=date(2099, 5, 1),
        end_date=date(2099, 5, 2),
        status=ReservationStatus.PENDING,
        requested_by_role=SITE.value,
    )
    intervention = ServiceIntervention(
        equipment_id=equipment.id,
        description="Permission test intervention",
        kind=InterventionKind.REVISION,
        scheduled_date=date.today(),
        status=InterventionStatus.PLANNED,
    )
    notification = Notification(
        role=role.value,
        title="Permission test notification",
        body="Notification for permission tests",
        key=f"permission-test:{role.value}:{uuid4().hex}",
    )
    user = User(
        email=f"permission-target-{uuid4().hex}@example.test",
        full_name="Permission test user",
        role=OPERATOR,
        password_hash="unused",
    )
    # Transfers go to their own depot, so that deleting `deletable_depot` stays allowed.
    transfer_target = Location(
        name="Transfer target depot", kind=LocationKind.DEPOT, address="Test address"
    )
    from app.modules.maintenance.models import Defect, DefectSeverity, DefectStatus

    defect = Defect(
        equipment_id=equipment.id,
        description="perm defect",
        severity=DefectSeverity.LOW,
        status=DefectStatus.OPEN,
    )
    db.add_all([reservation, intervention, notification, user, transfer_target, defect])
    db.flush()

    def machine_at_depot(label: str) -> Equipment:
        machine = Equipment(
            name=f"Transfer test {label}",
            type="loader",
            serial_no=f"permission-transfer-{label}-{uuid4().hex}",
            hourly_cost=10,
            location_id=depot.id,
        )
        db.add(machine)
        db.flush()
        return machine

    def transfer(status: TransferStatus) -> Transfer:
        item = Transfer(
            equipment_id=machine_at_depot(status.value).id,
            from_location_id=depot.id,
            to_location_id=transfer_target.id,
            transfer_date=date(2099, 6, 1),
            status=status,
            requested_by_id=user.id,
            requested_by_role=user.role.value,
        )
        db.add(item)
        db.flush()
        return item

    requested_transfer = transfer(TransferStatus.REQUESTED)
    approved_transfer = transfer(TransferStatus.APPROVED)
    transferable_equipment = machine_at_depot("new")

    return {
        "equipment_id": equipment.id,
        "deletable_equipment_id": deletable_equipment.id,
        "reservation_equipment_id": reservation_equipment.id,
        "site_id": site.id,
        "deletable_site_id": deletable_site.id,
        "depot_id": depot.id,
        "deletable_depot_id": deletable_depot.id,
        "reservation_id": reservation.id,
        "intervention_id": intervention.id,
        "notification_id": notification.id,
        "defect_id": defect.id,
        "user_id": user.id,
        "transfer_target_id": transfer_target.id,
        "requested_transfer_id": requested_transfer.id,
        "approved_transfer_id": approved_transfer.id,
        "transferable_equipment_id": transferable_equipment.id,
    }


def request_for_route(
    method: str, path: str, resources: dict[str, int], params: dict[str, str]
) -> tuple[str, dict[str, str], dict[str, object] | None]:
    if path == "/equipment/99999999/positions":
        path = f"/equipment/{resources['equipment_id']}/positions"
    elif path == "/equipment/99999999":
        if method == "DELETE":
            resource_id = resources["deletable_equipment_id"]
        else:
            resource_id = resources["equipment_id"]
        path = f"/equipment/{resource_id}"
    elif path == "/sites/99999999":
        if method == "DELETE":
            resource_id = resources["deletable_site_id"]
        else:
            resource_id = resources["site_id"]
        path = f"/sites/{resource_id}"
    elif path == "/locations/99999999":
        if method == "DELETE":
            resource_id = resources["deletable_depot_id"]
        else:
            resource_id = resources["depot_id"]
        path = f"/locations/{resource_id}"
    elif path.startswith("/reservations/99999999/"):
        path = path.replace("99999999", str(resources["reservation_id"]))
    elif path.startswith("/maintenance/interventions/99999999"):
        path = path.replace("99999999", str(resources["intervention_id"]))
    elif path == "/notifications/99999999/read":
        path = path.replace("99999999", str(resources["notification_id"]))
    elif path.startswith("/maintenance/defects/99999999"):
        path = path.replace("99999999", str(resources["defect_id"]))
    elif path == "/users/99999999":
        path = f"/users/{resources['user_id']}"
    elif path.startswith("/transfers/99999999"):
        key = "approved_transfer_id" if path.endswith("/complete") else "requested_transfer_id"
        path = path.replace("99999999", str(resources[key]))

    if path == "/reservations/alternatives":
        params = {
            "equipment_id": str(resources["equipment_id"]),
            "start": "2099-05-01",
            "end": "2099-05-02",
        }

    payload: dict[str, object] | None = None
    if method == "POST" and path.endswith("/positions") and "/equipment/" in path:
        payload = {"lat": 44.4, "lng": 26.1}
    elif method == "POST" and path == "/equipment":
        payload = {
            "name": "Created permission test equipment",
            "type": "loader",
            "serial_no": f"permission-created-{uuid4().hex}",
            "hourly_cost": 10,
        }
    elif method == "PATCH" and path.startswith("/equipment/"):
        payload = {"name": "Updated permission test equipment"}
    elif method == "POST" and path == "/sites":
        payload = {
            "name": "Created permission test site",
            "address": "Test address",
            "budget": 1000,
            "start_date": "2099-01-01",
            "end_date": "2099-12-31",
        }
    elif method == "PATCH" and path.startswith("/sites/"):
        payload = {"name": "Updated permission test site"}
    elif method == "POST" and path == "/transfers":
        payload = {
            "equipment_id": resources["transferable_equipment_id"],
            "to_location_id": resources["transfer_target_id"],
            "transfer_date": "2099-06-01",
        }
    elif method == "POST" and path == "/locations":
        payload = {
            "name": "Created permission test depot",
            "address": "Test address",
            "lat": 44.4,
            "lng": 26.1,
        }
    elif method == "PATCH" and path.startswith("/locations/"):
        payload = {"name": "Updated permission test depot"}
    elif method == "POST" and path == "/reservations":
        payload = {
            "equipment_id": resources["reservation_equipment_id"],
            "site_id": resources["site_id"],
            "start_date": "2099-05-01",
            "end_date": "2099-05-02",
        }
    elif method == "POST" and path == "/maintenance/defects":
        payload = {
            "equipment_id": resources["equipment_id"],
            "description": "Permission test defect",
            "severity": "low",
        }
    elif method == "POST" and path == "/maintenance/interventions":
        payload = {
            "equipment_id": resources["equipment_id"],
            "kind": "revision",
            "scheduled_date": "2099-05-01",
        }
    elif method == "PATCH" and path.startswith("/maintenance/interventions/"):
        payload = {"status": "in_progress"}
    elif method == "POST" and path.endswith("/parts"):
        payload = {"name": "Permission test part", "qty": 1, "unit_cost": 1}
    elif method == "POST" and path == "/operations/usage":
        payload = {
            "equipment_id": resources["equipment_id"],
            "site_id": resources["site_id"],
            "date": "2099-05-01",
            "hours": 1,
            "fuel_liters": 1,
        }
    elif method == "POST" and path == "/operations/checklists":
        payload = {
            "equipment_id": resources["equipment_id"],
            "date": "2099-05-01",
            "items": [{"name": "Brakes", "ok": True, "critical": True}],
        }
    elif method == "POST" and path == "/users":
        payload = {
            "email": f"permission-created-{uuid4().hex}@example.test",
            "full_name": "Created permission test user",
            "role": OPERATOR.value,
            "password": "temporary-password",
        }
    elif method == "PATCH" and path.startswith("/users/"):
        payload = {"full_name": "Updated permission test user"}

    return "/api/v1" + path, params, payload


@pytest.mark.parametrize("method,path,allowed,params", ROUTES)
@pytest.mark.parametrize("role", list(Role))
def test_permission_matrix(
    client: TestClient,
    db: Session,
    auth_headers: Callable[[Role], dict[str, str]],
    method: str,
    path: str,
    allowed: set[Role],
    params: dict[str, str],
    role: Role,
) -> None:
    resources = seed_resources(db, role)
    url, query, payload = request_for_route(method, path, resources, params)
    response = client.request(
        method,
        url,
        headers=auth_headers(role),
        params=query,
        json=payload,
    )

    if role in allowed:
        assert 200 <= response.status_code < 300, (method, path, role, response.text)
    else:
        assert response.status_code == 403, (method, path, role, response.text)
        assert response.json()["detail"] == "Insufficient permissions"


@pytest.mark.parametrize("method,path,allowed,params", ROUTES)
def test_every_protected_route_rejects_missing_or_spoofed_auth(
    client: TestClient,
    db: Session,
    method: str,
    path: str,
    allowed: set[Role],
    params: dict[str, str],
) -> None:
    resources = seed_resources(db, FLEET)
    url, query, payload = request_for_route(method, path, resources, params)
    with TestClient(app) as anonymous:
        for headers in ({}, {"X-Role": FLEET.value}):
            response = anonymous.request(
                method,
                url,
                headers=headers,
                params=query,
                json=payload,
            )
            assert response.status_code == 401, (method, path, response.text)


def test_token_role_cannot_be_overridden(
    client: TestClient, auth_headers: Callable[[Role], dict[str, str]]
) -> None:
    headers = {**auth_headers(OPERATOR), "X-Role": FLEET.value}
    response = client.post(
        "/api/v1/equipment",
        headers=headers,
        json={
            "name": "Spoofed role equipment",
            "type": "loader",
            "serial_no": f"permission-spoof-{uuid4().hex}",
            "hourly_cost": 10,
        },
    )
    assert response.status_code == 403


def test_authentication_uses_the_current_database_role(
    client: TestClient, db: Session, auth_headers: Callable[[Role], dict[str, str]]
) -> None:
    headers = auth_headers(OPERATOR)
    from app.modules.users.service import get_user_from_token

    user = get_user_from_token(db, headers["Authorization"].split()[1])
    user.role = FLEET
    db.flush()
    response = client.post(
        "/api/v1/equipment",
        headers=headers,
        json={
            "name": "Current role equipment",
            "type": "loader",
            "serial_no": f"permission-current-role-{uuid4().hex}",
            "hourly_cost": 10,
        },
    )
    assert response.status_code == 201
    user.is_active = False
    db.flush()
    assert client.get("/api/v1/equipment", headers=headers).status_code == 401


def test_health_and_login_are_public(db: Session) -> None:
    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app) as client:
            assert client.get("/api/health").status_code == 200
            assert client.post("/api/v1/auth/login", json={}).status_code == 422
    finally:
        app.dependency_overrides.pop(get_db, None)


def test_permission_matrix_covers_every_protected_route() -> None:
    from fastapi.routing import APIRoute

    actual = {
        (
            method,
            route.path.removeprefix("/api/v1")
            .replace("{equipment_id}", "99999999")
            .replace("{site_id}", "99999999")
            .replace("{location_id}", "99999999")
            .replace("{reservation_id}", "99999999")
            .replace("{intervention_id}", "99999999")
            .replace("{notification_id}", "99999999")
            .replace("{defect_id}", "99999999")
            .replace("{user_id}", "99999999")
            .replace("{transfer_id}", "99999999"),
        )
        for route in app.routes
        if isinstance(route, APIRoute)
        and route.path.startswith("/api/v1/")
        and route.path != "/api/v1/auth/login"
        for method in route.methods
    }
    assert actual == {(method, path) for method, path, _, _ in ROUTES}

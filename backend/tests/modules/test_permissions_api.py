"""Authorization for every protected API route, using real signed tokens."""

from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import Role
from app.main import app
from app.modules.users.models import User

FLEET = Role.FLEET_MANAGER
SITE = Role.SITE_MANAGER
MECHANIC = Role.MECHANIC
OPERATOR = Role.OPERATOR
ALL = set(Role)

# Invalid resource IDs and bodies keep the matrix from mutating business data.
ROUTES = [
    ("GET", "/equipment", ALL),
    ("GET", "/equipment/99999999", ALL),
    ("POST", "/equipment", {FLEET}),
    ("PATCH", "/equipment/99999999", {FLEET}),
    ("DELETE", "/equipment/99999999", {FLEET}),
    ("GET", "/sites", ALL),
    ("GET", "/sites/99999999", ALL),
    ("POST", "/sites", {FLEET}),
    ("PATCH", "/sites/99999999", {FLEET}),
    ("DELETE", "/sites/99999999", {FLEET}),
    ("GET", "/reservations", ALL),
    ("GET", "/reservations/calendar", ALL),
    ("GET", "/reservations/alternatives", ALL),
    ("POST", "/reservations", {FLEET, SITE}),
    ("POST", "/reservations/99999999/approve", {FLEET}),
    ("POST", "/reservations/99999999/reject", {FLEET}),
    ("POST", "/reservations/99999999/cancel", {FLEET, SITE}),
    ("GET", "/maintenance/due", ALL),
    ("GET", "/maintenance/defects", ALL),
    ("POST", "/maintenance/defects", ALL),
    ("GET", "/maintenance/interventions", ALL),
    ("GET", "/maintenance/interventions/99999999", ALL),
    ("POST", "/maintenance/interventions", {FLEET, MECHANIC}),
    ("PATCH", "/maintenance/interventions/99999999", {FLEET, MECHANIC}),
    ("POST", "/maintenance/interventions/99999999/parts", {FLEET, MECHANIC}),
    ("GET", "/operations/usage", ALL),
    ("GET", "/operations/checklists", ALL),
    ("POST", "/operations/usage", {FLEET, OPERATOR}),
    ("POST", "/operations/checklists", {FLEET, OPERATOR}),
    ("GET", "/dashboard/fleet", ALL),
    ("GET", "/dashboard/costs", ALL),
    ("GET", "/notifications", ALL),
    ("POST", "/notifications/read-all", ALL),
    ("POST", "/notifications/99999999/read", ALL),
]


@pytest.mark.parametrize("method,path,allowed", ROUTES)
@pytest.mark.parametrize("role", list(Role))
def test_permission_matrix(
    client: TestClient,
    auth_headers: Callable,
    method: str,
    path: str,
    allowed: set[Role],
    role: Role,
) -> None:
    response = client.request(method, "/api/v1" + path, headers=auth_headers(role), json={})
    if role in allowed:
        assert response.status_code not in (401, 403), (method, path, role, response.text)
    else:
        assert response.status_code == 403, (method, path, role, response.text)
        assert response.json()["detail"] == "Insufficient permissions"


@pytest.mark.parametrize("method,path,allowed", ROUTES)
def test_every_route_rejects_missing_or_spoofed_auth(
    client: TestClient, method: str, path: str, allowed: set[Role]
) -> None:
    with TestClient(app) as anonymous:
        for headers in ({}, {"X-Role": "fleet_manager"}):
            response = anonymous.request(method, "/api/v1" + path, headers=headers, json={})
            assert response.status_code == 401, (method, path, response.text)


def test_token_role_cannot_be_overridden(client: TestClient, auth_headers: Callable) -> None:
    headers = {**auth_headers(OPERATOR), "X-Role": "fleet_manager"}
    assert client.post("/api/v1/equipment", headers=headers, json={}).status_code == 403


def test_authentication_uses_the_current_database_role(
    client: TestClient, db: Session, auth_headers: Callable
) -> None:
    headers = auth_headers(OPERATOR)
    from app.modules.users.service import get_user_from_token

    user: User = get_user_from_token(db, headers["Authorization"].split()[1])
    user.role = FLEET
    db.flush()
    assert client.post("/api/v1/equipment", headers=headers, json={}).status_code == 422
    user.is_active = False
    db.flush()
    assert client.get("/api/v1/equipment", headers=headers).status_code == 401


def test_health_and_login_are_public(db: Session) -> None:
    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app) as client:
            assert client.get("/api/health").status_code == 200
            assert client.post("/api/v1/auth/login", json={}).status_code == 422
            assert client.get("/api/v1/auth/me").status_code == 401
    finally:
        app.dependency_overrides.pop(get_db, None)


def test_permission_matrix_covers_every_business_route() -> None:
    from fastapi.routing import APIRoute

    actual = {
        (
            method,
            route.path.removeprefix("/api/v1")
            .replace("{equipment_id}", "99999999")
            .replace("{site_id}", "99999999")
            .replace("{reservation_id}", "99999999")
            .replace("{intervention_id}", "99999999")
            .replace("{notification_id}", "99999999"),
        )
        for route in app.routes
        if isinstance(route, APIRoute)
        and route.path.startswith("/api/v1/")
        and not route.path.startswith("/api/v1/auth/")
        for method in route.methods
    }
    assert actual == {(method, path) for method, path, _ in ROUTES}

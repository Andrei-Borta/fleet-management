"""HTTP coverage for maintenance due dates and defect reporting."""

from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import UTC, date, datetime
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

import app.main as app_main
from app.core.config import settings
from app.core.db import get_db
from app.core.deps import Role
from app.main import app
from app.modules.equipment.models import Equipment, EquipmentStatus
from app.modules.maintenance.service import AUTO_REVISION_DESCRIPTION


def test_due_lists_overdue_equipment(client: TestClient) -> None:
    created = client.post(
        "/api/v1/equipment",
        json={
            "name": "Due excavator",
            "type": "maint-api-test",
            "serial_no": f"mt-api-{uuid4()}",
            "hourly_cost": 50,
            "service_interval_days": 1,
            "last_service_at": "2020-01-01T00:00:00Z",
        },
    ).json()
    try:
        response = client.get(
            "/api/v1/maintenance/due", params={"within_days": 0, "within_hours": 0}
        )
        assert response.status_code == 200
        row = next(item for item in response.json() if item["equipment_id"] == created["id"])
        assert row["overdue"] is True
        assert row["days_until_due"] < 0
        assert row["hours_until_due"] is None

        interventions = client.get(
            "/api/v1/maintenance/interventions", params={"equipment_id": created["id"]}
        ).json()
        assert len(interventions) == 1
        assert interventions[0]["kind"] == "revision"
        assert interventions[0]["status"] == "planned"
        assert interventions[0]["auto_planned"] is True
        assert interventions[0]["description"] == AUTO_REVISION_DESCRIPTION
        assert interventions[0]["scheduled_date"] == date.today().isoformat()

        # Calling /maintenance/due again is idempotent.
        assert client.get("/api/v1/maintenance/due").status_code == 200
        again = client.get(
            "/api/v1/maintenance/interventions", params={"equipment_id": created["id"]}
        ).json()
        assert len(again) == 1
    finally:
        client.delete(f"/api/v1/equipment/{created['id']}")


def test_app_startup_plans_due_revisions(
    db: Session, monkeypatch: pytest.MonkeyPatch, auth_headers: Callable[[Role], dict[str, str]]
) -> None:
    overdue = Equipment(
        name="Startup Crane",
        type="crane",
        serial_no=f"startup-{uuid4()}",
        hourly_cost=100,
        service_interval_days=10,
        last_service_at=datetime(2020, 1, 1, tzinfo=UTC),
    )
    db.add(overdue)
    db.flush()

    @contextmanager
    def test_session() -> Iterator[Session]:
        yield db

    monkeypatch.setattr(app_main, "SessionLocal", test_session)
    monkeypatch.setattr(settings, "plan_revisions_on_startup", True)
    with TestClient(app, headers=auth_headers(Role.FLEET_MANAGER)):
        pass
    monkeypatch.setattr(settings, "plan_revisions_on_startup", False)

    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app, headers=auth_headers(Role.FLEET_MANAGER)) as test_client:
            items = test_client.get(
                "/api/v1/maintenance/interventions", params={"equipment_id": overdue.id}
            ).json()
            assert len(items) == 1
            assert items[0]["auto_planned"] is True
            assert items[0]["kind"] == "revision"
    finally:
        app.dependency_overrides.pop(get_db, None)


def test_app_starts_when_startup_planning_fails(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    @contextmanager
    def broken_session() -> Iterator[Session]:
        raise OperationalError("SELECT 1", {}, Exception("database is down"))
        yield  # pragma: no cover

    monkeypatch.setattr(app_main, "SessionLocal", broken_session)
    monkeypatch.setattr(settings, "plan_revisions_on_startup", True)
    with TestClient(app) as test_client:
        assert test_client.get("/api/health").status_code == 200
    assert "Automatic revision planning at startup failed" in caplog.text


def test_due_rejects_negative_window(client: TestClient) -> None:
    assert client.get("/api/v1/maintenance/due", params={"within_days": -1}).status_code == 422
    assert client.get("/api/v1/maintenance/due", params={"within_hours": -1}).status_code == 422


DEFECTS = "/api/v1/maintenance/defects"


@pytest.fixture
def maintenance_client(
    db: Session, auth_headers: Callable[[Role], dict[str, str]]
) -> Iterator[TestClient]:
    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app, headers=auth_headers(Role.FLEET_MANAGER)) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.fixture
def equipment(db: Session) -> Equipment:
    item = Equipment(name="Loader", type="loader", serial_no=f"api-mnt-{uuid4()}", hourly_cost=10)
    db.add(item)
    db.commit()
    return item


def test_report_and_list_defects_http(maintenance_client: TestClient, equipment: Equipment) -> None:
    response = maintenance_client.post(
        DEFECTS,
        json={"equipment_id": equipment.id, "description": "Leaking hose", "severity": "medium"},
    )
    assert response.status_code == 201
    defect = response.json()
    assert defect["equipment_id"] == equipment.id
    assert defect["severity"] == "medium"
    assert defect["status"] == "open"
    assert defect["resolved_at"] is None
    assert defect["reported_at"]

    listed = maintenance_client.get(DEFECTS, params={"equipment_id": equipment.id}).json()
    assert listed == [defect]
    assert maintenance_client.get(
        DEFECTS, params={"equipment_id": equipment.id, "open": True}
    ).json() == [defect]
    resolved = maintenance_client.get(DEFECTS, params={"equipment_id": equipment.id, "open": False})
    assert resolved.json() == []


def test_critical_defect_blocks_equipment_http(
    maintenance_client: TestClient, db: Session, equipment: Equipment
) -> None:
    response = maintenance_client.post(
        DEFECTS,
        json={"equipment_id": equipment.id, "description": "Brake failure", "severity": "critical"},
    )
    assert response.status_code == 201
    db.refresh(equipment)
    assert equipment.status == EquipmentStatus.DEFECTIVE


def test_report_defect_for_missing_equipment_returns_404(maintenance_client: TestClient) -> None:
    response = maintenance_client.post(
        DEFECTS, json={"equipment_id": 99999999, "description": "Noise", "severity": "low"}
    )
    assert response.status_code == 404
    assert response.json() == {"detail": "Equipment not found"}


@pytest.mark.parametrize(
    "changes",
    [
        {"severity": "catastrophic"},
        {"severity": None},
        {"description": ""},
        {"description": "   "},
        {"equipment_id": "abc"},
    ],
)
def test_invalid_defect_returns_422(
    maintenance_client: TestClient, equipment: Equipment, changes: dict[str, object]
) -> None:
    body = {"equipment_id": equipment.id, "description": "Noise", "severity": "low"}
    assert maintenance_client.post(DEFECTS, json={**body, **changes}).status_code == 422


def test_missing_defect_field_returns_422(
    maintenance_client: TestClient, equipment: Equipment
) -> None:
    body = {"equipment_id": equipment.id, "severity": "low"}
    assert maintenance_client.post(DEFECTS, json=body).status_code == 422


def test_invalid_defect_list_filters_return_422(maintenance_client: TestClient) -> None:
    assert maintenance_client.get(DEFECTS, params={"open": "maybe"}).status_code == 422
    assert maintenance_client.get(DEFECTS, params={"equipment_id": "abc"}).status_code == 422

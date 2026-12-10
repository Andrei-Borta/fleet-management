"""HTTP contract for recommendations and ranked alternatives."""

from datetime import date, timedelta
from uuid import uuid4

from tests.modules.test_recommendations_service import (
    BUCHAREST,
    CLUJ,
    PLOIESTI,
    place,
    serviced,
    site_at,
)
from tests.modules.test_reservations_service import make_equipment


def test_maintenance_forecast_lists_predictions(client, db):
    machine = serviced(db, interval_days=30, days_ago=10)

    response = client.get("/api/v1/recommendations/maintenance")

    assert response.status_code == 200
    row = next(r for r in response.json() if r["equipment_id"] == machine.id)
    due = machine.last_service_at.date() + timedelta(days=30)
    assert row == {
        "equipment_id": machine.id,
        "equipment_name": "Machine",
        "avg_daily_hours": 0.0,
        "predicted_by_days": due.isoformat(),
        "predicted_by_hours": None,
        "predicted_service_date": due.isoformat(),
        "basis": "days",
    }


def test_alternatives_rank_by_distance_when_a_site_is_given(client, db):
    type_ = f"type-{uuid4().hex}"
    requested = make_equipment(db, type_=type_)
    far, near = make_equipment(db, type_=type_), make_equipment(db, type_=type_)
    place(db, far, CLUJ)
    place(db, near, PLOIESTI)
    site = site_at(db, BUCHAREST)
    start = date.today() + timedelta(days=1)
    params = {"equipment_id": requested.id, "start": start, "end": start}

    without_site = client.get("/api/v1/reservations/alternatives", params=params).json()
    with_site = client.get(
        "/api/v1/reservations/alternatives", params={**params, "site_id": site.id}
    ).json()

    assert [a["id"] for a in without_site] == [far.id, near.id]  # equal, ties by id
    assert [(a["id"], a["score"]) for a in with_site] == [(near.id, 100), (far.id, 70)]
    assert with_site[0]["reason"].endswith("closest (57 km)")

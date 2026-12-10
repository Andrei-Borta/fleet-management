from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy.orm import Session

from app.modules.equipment.models import Equipment, EquipmentStatus
from app.modules.logistics.models import Location, LocationKind
from app.modules.operations.models import UsageLog
from app.modules.recommendations.service import (
    average_daily_hours,
    forecast_maintenance,
    haversine_km,
    rank_alternatives,
)
from app.modules.sites.models import Site
from tests.modules.test_reservations_service import make_equipment, make_site

TODAY = date(2026, 12, 10)
# Bucharest and Cluj-Napoca, about 324 km apart.
BUCHAREST = (Decimal("44.4268"), Decimal("26.1025"))
CLUJ = (Decimal("46.7712"), Decimal("23.6236"))
PLOIESTI = (Decimal("44.9367"), Decimal("26.0129"))


def log_hours(db: Session, equipment: Equipment, site: Site, day: date, hours: float) -> None:
    db.add(
        UsageLog(
            equipment_id=equipment.id,
            site_id=site.id,
            date=day,
            hours=Decimal(str(hours)),
            fuel_liters=Decimal(0),
        )
    )
    db.flush()


def place(db: Session, equipment: Equipment, coords: tuple[Decimal, Decimal] | None) -> None:
    lat, lng = coords if coords else (None, None)
    equipment.location = Location(
        kind=LocationKind.DEPOT, name="Depot", address="Somewhere", lat=lat, lng=lng
    )
    db.flush()


def site_at(db: Session, coords: tuple[Decimal, Decimal]) -> Site:
    site = make_site(db)
    site.location = Location(
        kind=LocationKind.SITE, name=site.name, address=site.address, lat=coords[0], lng=coords[1]
    )
    db.flush()
    return site


def serviced(
    db: Session,
    *,
    interval_days: int | None = None,
    days_ago: int = 0,
    interval_hours: int | None = None,
    hours_since: int = 0,
    status: EquipmentStatus = EquipmentStatus.AVAILABLE,
) -> Equipment:
    equipment = make_equipment(db, status=status)
    equipment.service_interval_days = interval_days
    equipment.last_service_at = (
        datetime.combine(TODAY - timedelta(days=days_ago), datetime.min.time(), UTC)
        if interval_days
        else None
    )
    equipment.service_interval_hours = interval_hours
    equipment.last_service_hours = Decimal(0) if interval_hours else None
    equipment.engine_hours = Decimal(hours_since)
    db.flush()
    return equipment


def forecast_for(db: Session, equipment: Equipment):
    return next(f for f in forecast_maintenance(db, TODAY) if f.equipment_id == equipment.id)


# haversine_km


def test_haversine_known_distance():
    assert haversine_km(*map(float, BUCHAREST), *map(float, CLUJ)) == pytest.approx(324, abs=2)


def test_haversine_same_point_is_zero():
    assert haversine_km(44.0, 26.0, 44.0, 26.0) == 0


# average_daily_hours


def test_average_counts_only_the_last_30_days(db):
    machine, site = make_equipment(db), make_site(db)
    log_hours(db, machine, site, TODAY, 30)
    log_hours(db, machine, site, TODAY - timedelta(days=29), 15)
    log_hours(db, machine, site, TODAY - timedelta(days=30), 100)  # outside the window
    log_hours(db, machine, site, TODAY + timedelta(days=1), 100)  # future, ignored

    assert average_daily_hours(db, [machine.id], TODAY) == {machine.id: Decimal("1.50")}


def test_average_is_zero_without_logs(db):
    machine = make_equipment(db)
    assert average_daily_hours(db, [machine.id], TODAY) == {machine.id: Decimal("0.00")}


def test_average_of_no_machines_is_empty(db):
    assert average_daily_hours(db, [], TODAY) == {}


# forecast_maintenance


def test_forecast_by_days(db):
    machine = serviced(db, interval_days=90, days_ago=80)

    forecast = forecast_for(db, machine)

    assert forecast.predicted_by_days == TODAY + timedelta(days=10)
    assert forecast.predicted_by_hours is None
    assert forecast.predicted_service_date == TODAY + timedelta(days=10)
    assert forecast.basis == "days"


def test_forecast_overdue_by_days_is_today(db):
    machine = serviced(db, interval_days=30, days_ago=35)

    forecast = forecast_for(db, machine)

    assert forecast.predicted_by_days == TODAY
    assert forecast.predicted_service_date == TODAY
    assert forecast.basis == "days"


def test_forecast_by_hours_from_recent_usage(db):
    machine, site = serviced(db, interval_hours=250, hours_since=200), make_site(db)
    log_hours(db, machine, site, TODAY, 150)  # 5 h a day: 50 h left -> 10 days

    forecast = forecast_for(db, machine)

    assert forecast.avg_daily_hours == Decimal("5.00")
    assert forecast.predicted_by_hours == TODAY + timedelta(days=10)
    assert forecast.basis == "hours"


def test_forecast_rounds_partial_days_up(db):
    machine, site = serviced(db, interval_hours=250, hours_since=200), make_site(db)
    log_hours(db, machine, site, TODAY, 120)  # 4 h a day: 50 h left -> 12.5 days
    assert forecast_for(db, machine).predicted_by_hours == TODAY + timedelta(days=13)


def test_forecast_hours_already_due_is_today(db):
    machine = serviced(db, interval_hours=250, hours_since=260)
    assert forecast_for(db, machine).predicted_by_hours == TODAY


def test_forecast_hours_without_usage_cannot_be_predicted(db):
    machine = serviced(db, interval_hours=250, hours_since=100)
    forecast = forecast_for(db, machine)
    assert forecast.predicted_by_hours is None
    assert forecast.predicted_service_date is None
    assert forecast.basis is None


def test_forecast_takes_the_earlier_of_days_and_hours(db):
    machine, site = serviced(db, interval_days=90, days_ago=0, interval_hours=250), make_site(db)
    log_hours(db, machine, site, TODAY, 300)  # 10 h a day -> 25 days, before 90

    forecast = forecast_for(db, machine)

    assert forecast.predicted_by_days == TODAY + timedelta(days=90)
    assert forecast.predicted_service_date == TODAY + timedelta(days=25)
    assert forecast.basis == "hours"


def test_forecast_prefers_days_when_both_fall_on_the_same_date(db):
    machine, site = serviced(db, interval_days=10, interval_hours=100), make_site(db)
    log_hours(db, machine, site, TODAY, 300)  # 10 h a day -> 10 days
    assert forecast_for(db, machine).basis == "days"


def test_forecast_skips_retired_machines(db):
    retired = serviced(db, interval_days=30, status=EquipmentStatus.RETIRED)
    assert retired.id not in {f.equipment_id for f in forecast_maintenance(db, TODAY)}


def test_forecast_lists_soonest_first_and_unpredictable_last(db):
    unknown = serviced(db)
    later = serviced(db, interval_days=60)
    sooner = serviced(db, interval_days=30)
    ids = {unknown.id, later.id, sooner.id}

    order = [f.equipment_id for f in forecast_maintenance(db, TODAY) if f.equipment_id in ids]

    assert order == [sooner.id, later.id, unknown.id]


# rank_alternatives


def test_rank_nothing_returns_empty(db):
    assert rank_alternatives(db, [], None, TODAY) == []


def test_rank_without_site_scores_use_and_cost(db):
    cheap, pricey = make_equipment(db, hourly_cost=30), make_equipment(db, hourly_cost=90)

    ranked = rank_alternatives(db, [pricey, cheap], None, TODAY)

    assert [(e.id, score) for e, score, _ in ranked] == [(cheap.id, 85), (pricey.id, 55)]
    assert ranked[0][2] == "Free for the whole period, 0% used in the last 30 days, lowest cost"
    assert ranked[1][2] == "Free for the whole period, 0% used in the last 30 days"


def test_rank_penalises_recent_use(db):
    idle, busy, site = make_equipment(db), make_equipment(db), make_site(db)
    log_hours(db, busy, site, TODAY, 120)  # 4 h a day of 8 -> 50%

    ranked = rank_alternatives(db, [busy, idle], None, TODAY)

    assert [(e.id, score) for e, score, _ in ranked] == [(idle.id, 85), (busy.id, 65)]
    assert "50% used in the last 30 days" in ranked[1][2]


def test_rank_caps_use_at_a_full_working_day(db):
    machine, site = make_equipment(db), make_site(db)
    log_hours(db, machine, site, TODAY, 600)  # 20 h a day

    [(_, score, reason)] = rank_alternatives(db, [machine], None, TODAY)

    assert score == 45
    assert "100% used" in reason


def test_rank_prefers_the_machine_closest_to_the_site(db):
    near, far, unknown = make_equipment(db), make_equipment(db), make_equipment(db)
    place(db, near, PLOIESTI)
    place(db, far, CLUJ)
    place(db, unknown, None)
    site = site_at(db, BUCHAREST)

    ranked = rank_alternatives(db, [far, unknown, near], site.id, TODAY)

    assert [(e.id, score) for e, score, _ in ranked] == [
        (near.id, 100),
        (unknown.id, 85),
        (far.id, 70),
    ]
    assert ranked[0][2].endswith("closest (57 km)")
    assert ranked[1][2].endswith("distance unknown")
    assert ranked[2][2].endswith("km away")


def test_rank_site_without_coordinates_gives_no_distance_bonus(db):
    machine, site = make_equipment(db), make_site(db)
    place(db, machine, PLOIESTI)

    [(_, score, reason)] = rank_alternatives(db, [machine], site.id, TODAY)

    assert score == 85
    assert reason.endswith("distance unknown")


def test_rank_unknown_site_gives_no_distance_bonus(db):
    machine = make_equipment(db)
    [(_, score, reason)] = rank_alternatives(db, [machine], 99999999, TODAY)
    assert score == 85
    assert reason.endswith("distance unknown")


def test_rank_ties_by_cost_then_id(db):
    first, second = make_equipment(db), make_equipment(db)
    ranked = rank_alternatives(db, [second, first], None, TODAY)
    assert [e.id for e, _, _ in ranked] == [first.id, second.id]

"""Explainable recommendations: service forecasts and ranked alternatives. No machine learning."""

import math
from collections.abc import Sequence
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.equipment.models import Equipment, EquipmentStatus
from app.modules.maintenance.rules import days_until_due, hours_until_due
from app.modules.operations.models import UsageLog
from app.modules.recommendations.schemas import MaintenanceForecastRead
from app.modules.sites.models import Site

WINDOW_DAYS = 30
WORKDAY_HOURS = Decimal(8)
USE_POINTS, COST_POINTS, DISTANCE_POINTS = 40, 30, 30
EARTH_RADIUS_KM = 6371.0


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance between two points in kilometres."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi, d_lambda = math.radians(lat2 - lat1), math.radians(lng2 - lng1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


def average_daily_hours(
    db: Session, equipment_ids: Sequence[int], today: date
) -> dict[int, Decimal]:
    """Logged hours per day over the last 30 days (today included); 0 for machines with no logs."""
    rows = db.execute(
        select(UsageLog.equipment_id, func.sum(UsageLog.hours))
        .where(
            UsageLog.equipment_id.in_(equipment_ids),
            UsageLog.date.between(today - timedelta(days=WINDOW_DAYS - 1), today),
        )
        .group_by(UsageLog.equipment_id)
    ).all()
    totals = {equipment_id: total for equipment_id, total in rows}
    return {
        equipment_id: (totals.get(equipment_id, Decimal(0)) / WINDOW_DAYS).quantize(
            Decimal("0.01"), ROUND_HALF_UP
        )
        for equipment_id in equipment_ids
    }


def _predicted_by_hours(equipment: Equipment, avg: Decimal, today: date) -> date | None:
    remaining = hours_until_due(equipment)
    if remaining is None:
        return None
    if remaining <= 0:
        return today
    if avg == 0:
        return None
    return today + timedelta(days=math.ceil(remaining / avg))


def forecast_maintenance(db: Session, today: date) -> list[MaintenanceForecastRead]:
    """Predicted next service of every machine that is not retired, soonest first."""
    machines = db.scalars(
        select(Equipment).where(Equipment.status != EquipmentStatus.RETIRED).order_by(Equipment.id)
    ).all()
    averages = average_daily_hours(db, [m.id for m in machines], today)
    forecasts = []
    for machine in machines:
        days = days_until_due(machine, today)
        # Overdue is due today, as for hours: a forecast is never in the past.
        by_days = None if days is None else today + timedelta(days=max(days, 0))
        by_hours = _predicted_by_hours(machine, averages[machine.id], today)
        predicted = min((d for d in (by_days, by_hours) if d is not None), default=None)
        basis = None if predicted is None else "days" if predicted == by_days else "hours"
        forecasts.append(
            MaintenanceForecastRead(
                equipment_id=machine.id,
                equipment_name=machine.name,
                avg_daily_hours=averages[machine.id],
                predicted_by_days=by_days,
                predicted_by_hours=by_hours,
                predicted_service_date=predicted,
                basis=basis,
            )
        )
    # Stable sort keeps id order for ties; machines without a prediction go last.
    return sorted(
        forecasts,
        key=lambda f: (f.predicted_service_date is None, f.predicted_service_date or today),
    )


def _scaled(value: float, low: float, high: float, points: int) -> float:
    """Full points at the lowest value, none at the highest; full points when all are equal."""
    return points if high == low else points * (high - value) / (high - low)


def rank_alternatives(
    db: Session, candidates: Sequence[Equipment], site_id: int | None, today: date
) -> list[tuple[Equipment, int, str]]:
    """Score free candidates 0–100 by low recent use, low cost and short distance to the site.

    Returns `(equipment, score, reason)`, best first; ties by cost, then id.
    """
    if not candidates:
        return []
    averages = average_daily_hours(db, [c.id for c in candidates], today)
    site = db.get(Site, site_id) if site_id is not None else None
    distances: dict[int, float] = {}
    if site is not None and site.lat is not None and site.lng is not None:
        for c in candidates:
            if c.location is not None and c.location.lat is not None and c.location.lng is not None:
                distances[c.id] = haversine_km(
                    float(c.location.lat), float(c.location.lng), float(site.lat), float(site.lng)
                )
    costs = [float(c.hourly_cost) for c in candidates]
    min_cost, max_cost = min(costs), max(costs)
    nearest, farthest = min(distances.values(), default=0.0), max(distances.values(), default=0.0)

    ranked = []
    for c in candidates:
        utilization = min(averages[c.id] / WORKDAY_HOURS, Decimal(1))
        score = USE_POINTS * float(1 - utilization)
        score += _scaled(float(c.hourly_cost), min_cost, max_cost, COST_POINTS)
        reason = [
            "Free for the whole period",
            f"{round(utilization * 100)}% used in the last 30 days",
        ]
        if float(c.hourly_cost) == min_cost:
            reason.append("lowest cost")
        if c.id in distances:
            km = distances[c.id]
            score += _scaled(km, nearest, farthest, DISTANCE_POINTS)
            reason.append(f"closest ({km:.0f} km)" if km == nearest else f"{km:.0f} km away")
        else:
            score += DISTANCE_POINTS / 2
            if site_id is not None:
                reason.append("distance unknown")
        ranked.append((c, round(score), ", ".join(reason)))
    return sorted(ranked, key=lambda r: (-r[1], r[0].hourly_cost, r[0].id))

"""Response models for recommendations."""

from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, field_serializer


class MaintenanceForecastRead(BaseModel):
    """When a machine is expected to need its next service, from its recent usage."""

    equipment_id: int
    equipment_name: str
    avg_daily_hours: Decimal
    predicted_by_days: date | None
    predicted_by_hours: date | None
    predicted_service_date: date | None
    basis: Literal["days", "hours"] | None

    @field_serializer("avg_daily_hours", when_used="json")
    def serialize_hours(self, value: Decimal) -> float:
        return float(value)

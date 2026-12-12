"""Request and response models for construction sites."""

from datetime import date
from decimal import Decimal
from typing import Annotated, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_serializer,
    field_validator,
    model_validator,
)
from pydantic.json_schema import SkipJsonSchema

from app.modules.logistics.schemas import Latitude, Longitude

Name = Annotated[str, Field(min_length=1, max_length=200, pattern=r".*\S.*")]
Address = Annotated[str, Field(min_length=1, max_length=500, pattern=r".*\S.*")]
Budget = Annotated[Decimal, Field(ge=0, max_digits=14, decimal_places=2, allow_inf_nan=False)]


class SiteFields(BaseModel):
    name: Name
    address: Address
    budget: Budget
    start_date: date
    end_date: date


class SiteCreate(SiteFields):
    # Optional coordinates of the site's location; without them it uses the main depot's.
    lat: Latitude | None = None
    lng: Longitude | None = None

    @model_validator(mode="after")
    def check_dates(self) -> Self:
        if self.end_date < self.start_date:
            raise ValueError("end_date must not be before start_date")
        if (self.lat is None) != (self.lng is None):
            raise ValueError("lat and lng must be given together")
        return self


class SiteUpdate(BaseModel):
    name: Name | SkipJsonSchema[None] = None
    address: Address | SkipJsonSchema[None] = None
    budget: Budget | SkipJsonSchema[None] = None
    start_date: date | SkipJsonSchema[None] = None
    end_date: date | SkipJsonSchema[None] = None
    lat: Latitude | SkipJsonSchema[None] = None
    lng: Longitude | SkipJsonSchema[None] = None
    archived: bool | SkipJsonSchema[None] = None

    @field_validator(
        "name",
        "address",
        "budget",
        "start_date",
        "end_date",
        "lat",
        "lng",
        "archived",
        mode="before",
    )
    @classmethod
    def reject_null(cls, value: object) -> object:
        if value is None:
            raise ValueError("field cannot be null")
        return value

    @model_validator(mode="after")
    def check_coordinates(self) -> Self:
        if ("lat" in self.model_fields_set) != ("lng" in self.model_fields_set):
            raise ValueError("lat and lng must be given together")
        return self


class SiteRead(SiteFields):
    model_config = ConfigDict(from_attributes=True)

    id: int
    archived: bool
    location_id: int | None
    lat: Decimal | None
    lng: Decimal | None
    boundary: list[list[float]] | None = None

    @field_serializer("budget", when_used="json")
    def serialize_budget(self, value: Decimal) -> float:
        return float(value)

    @field_serializer("lat", "lng", when_used="json")
    def serialize_coordinate(self, value: Decimal | None) -> float | None:
        return None if value is None else float(value)

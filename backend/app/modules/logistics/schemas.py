"""Request and response models for locations."""

from datetime import date, datetime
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

from app.core.deps import Role
from app.modules.equipment.models import EquipmentStatus
from app.modules.logistics.models import LocationKind, TransferStatus

Name = Annotated[str, Field(min_length=1, max_length=200, pattern=r".*\S.*")]
Address = Annotated[str, Field(min_length=1, max_length=500, pattern=r".*\S.*")]
Latitude = Annotated[Decimal, Field(ge=-90, le=90, max_digits=9, decimal_places=6)]
Longitude = Annotated[Decimal, Field(ge=-180, le=180, max_digits=9, decimal_places=6)]


class DepotCreate(BaseModel):
    name: Name
    address: Address
    lat: Latitude
    lng: Longitude


class DepotUpdate(BaseModel):
    name: Name | SkipJsonSchema[None] = None
    address: Address | SkipJsonSchema[None] = None
    lat: Latitude | SkipJsonSchema[None] = None
    lng: Longitude | SkipJsonSchema[None] = None

    @field_validator("name", "address", "lat", "lng", mode="before")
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


class LocationSummary(BaseModel):
    """Where a machine is, as shown next to it."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    kind: LocationKind


class LocationRead(LocationSummary):
    site_id: int | None
    address: str
    lat: Decimal | None
    lng: Decimal | None
    boundary: list[list[float]] | None = None

    @field_serializer("lat", "lng", when_used="json")
    def serialize_coordinate(self, value: Decimal | None) -> float | None:
        return None if value is None else float(value)


class PositionCreate(BaseModel):
    lat: Latitude
    lng: Longitude


class PositionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    equipment_id: int
    lat: Decimal
    lng: Decimal
    recorded_at: datetime

    @field_serializer("lat", "lng", when_used="json")
    def serialize_coordinate(self, value: Decimal) -> float:
        return float(value)


class LatestPositionRead(BaseModel):
    equipment_id: int
    equipment_name: str
    equipment_status: EquipmentStatus
    equipment_type: str
    location: LocationSummary | None
    location_id: int | None
    lat: Decimal
    lng: Decimal
    recorded_at: datetime
    # True when the tracker has been silent longer than OFFLINE_AFTER: shown at its last position.
    is_offline: bool

    @field_serializer("lat", "lng", when_used="json")
    def serialize_coordinate(self, value: Decimal) -> float:
        return float(value)


class TransferCreate(BaseModel):
    """A request to move a machine from where it is now to another location."""

    equipment_id: int
    to_location_id: int
    transfer_date: date
    note: Annotated[str, Field(max_length=1000)] | None = None


class TransferEquipmentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    type: str


class TransferUserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    role: Role


class TransferRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    equipment: TransferEquipmentRead
    from_location: LocationSummary
    to_location: LocationSummary
    transfer_date: date
    status: TransferStatus
    requested_by: TransferUserRead | None  # None if the account was removed
    requested_by_role: Role
    note: str | None
    created_at: datetime
    completed_at: datetime | None

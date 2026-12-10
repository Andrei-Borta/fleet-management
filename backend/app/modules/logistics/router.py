from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from app.core.deps import DbSession, Role, require_roles
from app.modules.logistics import service
from app.modules.logistics.models import LocationKind
from app.modules.logistics.schemas import (
    DepotCreate,
    DepotUpdate,
    LatestPositionRead,
    LocationRead,
)

router = APIRouter(prefix="/locations", tags=["locations"])
positions_router = APIRouter(prefix="/logistics", tags=["logistics"])

FLEET_ONLY = [Depends(require_roles(Role.FLEET_MANAGER))]


@router.get("", response_model=list[LocationRead])
def list_locations(
    db: DbSession, kind: Annotated[LocationKind | None, Query()] = None
) -> list[LocationRead]:
    return [LocationRead.model_validate(item) for item in service.list_locations(db, kind)]


@router.post(
    "", response_model=LocationRead, status_code=status.HTTP_201_CREATED, dependencies=FLEET_ONLY
)
def create_depot(db: DbSession, data: DepotCreate) -> LocationRead:
    return LocationRead.model_validate(service.create_depot(db, data))


@router.get("/{location_id}", response_model=LocationRead)
def get_location(db: DbSession, location_id: int) -> LocationRead:
    return LocationRead.model_validate(service.get_location(db, location_id))


@router.patch("/{location_id}", response_model=LocationRead, dependencies=FLEET_ONLY)
def update_depot(db: DbSession, location_id: int, data: DepotUpdate) -> LocationRead:
    return LocationRead.model_validate(service.update_depot(db, location_id, data))


@router.delete("/{location_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=FLEET_ONLY)
def delete_depot(db: DbSession, location_id: int) -> Response:
    service.delete_depot(db, location_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@positions_router.get("/positions/latest", response_model=list[LatestPositionRead])
def list_latest_positions(db: DbSession) -> list[LatestPositionRead]:
    return service.list_latest_positions(db)

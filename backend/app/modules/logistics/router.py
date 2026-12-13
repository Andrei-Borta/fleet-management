from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from app.core.deps import CurrentUser, DbSession, Role, require_roles
from app.modules.logistics import service
from app.modules.logistics.models import LocationKind, TransferStatus
from app.modules.logistics.schemas import (
    DepotCreate,
    DepotUpdate,
    LatestPositionRead,
    LocationRead,
    TransferCreate,
    TransferRead,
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
def list_latest_positions(
    db: DbSession, location_id: int | None = None, equipment_id: int | None = None
) -> list[LatestPositionRead]:
    return service.list_latest_positions(db, location_id=location_id, equipment_id=equipment_id)


transfers_router = APIRouter(prefix="/transfers", tags=["transfers"])


@transfers_router.get("", response_model=list[TransferRead])
def list_transfers(
    db: DbSession,
    transfer_status: Annotated[TransferStatus | None, Query(alias="status")] = None,
    equipment_id: int | None = None,
) -> list[TransferRead]:
    transfers = service.list_transfers(db, transfer_status, equipment_id)
    return [TransferRead.model_validate(transfer) for transfer in transfers]


@transfers_router.post(
    "",
    response_model=TransferRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles(Role.FLEET_MANAGER, Role.SITE_MANAGER))],
)
def create_transfer(db: DbSession, user: CurrentUser, data: TransferCreate) -> TransferRead:
    return TransferRead.model_validate(service.create_transfer(db, data, user))


@transfers_router.get("/{transfer_id}", response_model=TransferRead)
def get_transfer(db: DbSession, transfer_id: int) -> TransferRead:
    return TransferRead.model_validate(service.get_transfer(db, transfer_id))


@transfers_router.post(
    "/{transfer_id}/approve", response_model=TransferRead, dependencies=FLEET_ONLY
)
def approve_transfer(db: DbSession, transfer_id: int) -> TransferRead:
    return TransferRead.model_validate(service.approve_transfer(db, transfer_id))


@transfers_router.post(
    "/{transfer_id}/reject", response_model=TransferRead, dependencies=FLEET_ONLY
)
def reject_transfer(db: DbSession, transfer_id: int) -> TransferRead:
    return TransferRead.model_validate(service.reject_transfer(db, transfer_id))


@transfers_router.post(
    "/{transfer_id}/complete", response_model=TransferRead, dependencies=FLEET_ONLY
)
def complete_transfer(db: DbSession, transfer_id: int) -> TransferRead:
    return TransferRead.model_validate(service.complete_transfer(db, transfer_id))


@transfers_router.post(
    "/{transfer_id}/cancel", response_model=TransferRead, dependencies=FLEET_ONLY
)
def cancel_transfer(db: DbSession, transfer_id: int) -> TransferRead:
    return TransferRead.model_validate(service.cancel_transfer(db, transfer_id))

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from app.core.deps import DbSession, Role, require_roles
from app.modules.equipment import service
from app.modules.equipment.models import EquipmentStatus
from app.modules.equipment.schemas import EquipmentCreate, EquipmentRead, EquipmentUpdate
from app.modules.logistics.schemas import PositionCreate, PositionRead
from app.modules.logistics.service import record_position

router = APIRouter(prefix="/equipment", tags=["equipment"])


@router.get("", response_model=list[EquipmentRead])
def list_equipment(
    db: DbSession,
    equipment_type: Annotated[str | None, Query(alias="type")] = None,
    equipment_status: Annotated[EquipmentStatus | None, Query(alias="status")] = None,
    available_from: date | None = None,
    available_to: date | None = None,
    location_id: int | None = None,
) -> list[EquipmentRead]:
    items = service.list_equipment(
        db, equipment_type, equipment_status, available_from, available_to, location_id
    )
    return [EquipmentRead.model_validate(item) for item in items]


@router.post(
    "",
    response_model=EquipmentRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles(Role.FLEET_MANAGER))],
)
def create_equipment(db: DbSession, data: EquipmentCreate) -> EquipmentRead:
    return EquipmentRead.model_validate(service.create_equipment(db, data))


@router.get("/{equipment_id}", response_model=EquipmentRead)
def get_equipment(db: DbSession, equipment_id: int) -> EquipmentRead:
    return EquipmentRead.model_validate(service.get_equipment(db, equipment_id))


@router.patch(
    "/{equipment_id}",
    response_model=EquipmentRead,
    dependencies=[Depends(require_roles(Role.FLEET_MANAGER))],
)
def update_equipment(db: DbSession, equipment_id: int, data: EquipmentUpdate) -> EquipmentRead:
    return EquipmentRead.model_validate(service.update_equipment(db, equipment_id, data))


@router.delete(
    "/{equipment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_roles(Role.FLEET_MANAGER))],
)
def delete_equipment(db: DbSession, equipment_id: int) -> Response:
    service.delete_equipment(db, equipment_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{equipment_id}/positions",
    response_model=PositionRead,
    status_code=status.HTTP_201_CREATED,
)
def create_equipment_position(
    db: DbSession, equipment_id: int, data: PositionCreate
) -> PositionRead:
    return PositionRead.model_validate(record_position(db, equipment_id, data))

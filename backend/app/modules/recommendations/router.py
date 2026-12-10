from datetime import date

from fastapi import APIRouter

from app.core.deps import DbSession
from app.modules.recommendations import service
from app.modules.recommendations.schemas import MaintenanceForecastRead

router = APIRouter(prefix="/recommendations", tags=["recommendations"])


@router.get("/maintenance", response_model=list[MaintenanceForecastRead])
def maintenance_forecast(db: DbSession) -> list[MaintenanceForecastRead]:
    return service.forecast_maintenance(db, date.today())

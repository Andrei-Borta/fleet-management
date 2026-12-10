from fastapi import APIRouter, Depends

from app.core.deps import get_current_user
from app.modules.auth.router import router as auth
from app.modules.dashboard.router import router as dashboard
from app.modules.equipment.router import router as equipment
from app.modules.logistics.router import positions_router
from app.modules.logistics.router import router as locations
from app.modules.logistics.router import transfers_router as transfers
from app.modules.maintenance.router import router as maintenance
from app.modules.notifications.router import router as notifications
from app.modules.operations.router import router as operations
from app.modules.recommendations.router import router as recommendations
from app.modules.reservations.router import router as reservations
from app.modules.sites.router import router as sites
from app.modules.users.router import router as users

api_router = APIRouter()
api_router.include_router(auth)
api_router.include_router(users)
for r in (
    equipment,
    sites,
    locations,
    transfers,
    positions_router,
    reservations,
    maintenance,
    operations,
    dashboard,
    recommendations,
    notifications,
):
    api_router.include_router(r, dependencies=[Depends(get_current_user)])

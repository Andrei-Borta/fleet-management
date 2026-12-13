import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import SQLAlchemyError

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.db import SessionLocal
from app.core.errors import register_error_handlers
from app.modules.maintenance.service import plan_due_revisions
from app.modules.reservations.router import reservation_conflict_handler
from app.modules.reservations.service import ReservationConflictError

logger = logging.getLogger(__name__)


def plan_revisions_on_startup() -> None:
    """Plan due revisions once at startup. A database problem is logged, not fatal: the API
    still starts, and the next usage log or `GET /maintenance/due` plans them."""
    try:
        with SessionLocal() as db:
            if plan_due_revisions(db):
                db.commit()
    except SQLAlchemyError:
        logger.exception("Automatic revision planning at startup failed")


def warn_if_auth_unconfigured() -> None:
    """Say at startup, not at the first sign-in, that sign-in can't work without a secret."""
    if not settings.jwt_secret:
        logger.warning(
            "JWT_SECRET is not set: sign-in answers 503 until it is (see backend/.env.example)."
        )


@asynccontextmanager
async def lifespan(_application: FastAPI) -> AsyncIterator[None]:
    warn_if_auth_unconfigured()
    if settings.plan_revisions_on_startup:
        plan_revisions_on_startup()
    yield


app = FastAPI(title="Fleet Management API", version="0.1.0", lifespan=lifespan)
register_error_handlers(app)
app.add_exception_handler(ReservationConflictError, reservation_conflict_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",")],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", tags=["health"])
def health() -> dict[str, str]:
    return {"status": "ok"}


app.include_router(api_router, prefix="/api/v1")

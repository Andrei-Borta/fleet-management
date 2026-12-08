from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.db import SessionLocal, get_db
from app.core.errors import register_error_handlers
from app.modules.maintenance.service import plan_due_revisions
from app.modules.reservations.router import reservation_conflict_handler
from app.modules.reservations.service import ReservationConflictError


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    # Tests override get_db with an uncommitted transaction; running a separate
    # session on startup would bypass it and contend with row locks.
    if get_db not in application.dependency_overrides:
        with SessionLocal() as db:
            if plan_due_revisions(db):
                db.commit()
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

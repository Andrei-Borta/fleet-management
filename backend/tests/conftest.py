from collections.abc import Callable, Iterator
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

import app.modules.operations.models
from app.core.config import settings
from app.core.db import engine, get_db
from app.core.deps import Role
from app.main import app
from app.modules.users.models import User
from app.modules.users.service import create_access_token

# Every TestClient starts the app; planning in its own session would bypass the test transaction.
settings.plan_revisions_on_startup = False


@pytest.fixture
def auth_headers(db: Session, monkeypatch: pytest.MonkeyPatch) -> Callable[[Role], dict[str, str]]:
    monkeypatch.setattr(settings, "jwt_secret", "test-auth-secret-that-is-long-enough")
    cached: dict[Role, dict[str, str]] = {}

    def headers(role: Role) -> dict[str, str]:
        if role not in cached:
            user = User(
                email=f"{uuid4()}@example.test",
                full_name="Test User",
                role=role,
                password_hash="unused",
            )
            db.add(user)
            db.flush()
            cached[role] = {"Authorization": f"Bearer {create_access_token(db, user)}"}
        return cached[role]

    return headers


@pytest.fixture
def client(db: Session, auth_headers: Callable[[Role], dict[str, str]]) -> Iterator[TestClient]:
    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app, headers=auth_headers(Role.FLEET_MANAGER)) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.fixture
def site_manager(auth_headers: Callable[[Role], dict[str, str]]) -> dict[str, str]:
    return auth_headers(Role.SITE_MANAGER)


@pytest.fixture
def mechanic(auth_headers: Callable[[Role], dict[str, str]]) -> dict[str, str]:
    return auth_headers(Role.MECHANIC)


@pytest.fixture
def db() -> Iterator[Session]:
    """Isolate each test, including service calls that commit or roll back."""
    with engine.connect() as connection:
        transaction = connection.begin()
        with Session(bind=connection, join_transaction_mode="create_savepoint") as session:
            try:
                yield session
            finally:
                session.close()
                transaction.rollback()

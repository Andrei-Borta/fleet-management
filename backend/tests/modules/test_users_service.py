from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi.testclient import TestClient
from pwdlib import PasswordHash
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import get_db
from app.core.deps import Role
from app.main import app
from app.modules.notifications.models import Notification
from app.modules.users import service
from app.modules.users.models import User
from seed import seed


@pytest.fixture(autouse=True)
def secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "jwt_secret", "test-only-authentication-secret-32-characters")


@pytest.fixture
def user(db: Session) -> User:
    user = User(
        email="person@example.com",
        full_name="Test User",
        role=Role.OPERATOR,
        password_hash=PasswordHash.recommended().hash("correct-password"),
    )
    db.add(user)
    db.flush()
    return user


@pytest.fixture
def auth_client(db: Session):
    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app) as client:
            yield client
    finally:
        app.dependency_overrides.pop(get_db, None)


def test_authenticate_user(db: Session, user: User) -> None:
    assert service.authenticate_user(db, " PERSON@example.com ", "correct-password") == user
    for email, password in [(user.email, "wrong"), ("missing@example.com", "correct-password")]:
        with pytest.raises(service.AuthenticationError):
            service.authenticate_user(db, email, password)
    user.is_active = False
    with pytest.raises(service.AuthenticationError):
        service.authenticate_user(db, user.email, "correct-password")


def test_token_round_trip_and_account_changes(db: Session, user: User) -> None:
    token = service.create_access_token(db, user)
    claims = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    assert claims["sub"] == str(user.id)
    assert claims["role"] == "operator"
    assert claims["exp"] - claims["iat"] == 8 * 60 * 60
    assert service.get_user_from_token(db, token) == user
    user.is_active = False
    with pytest.raises(service.AuthenticationError):
        service.get_user_from_token(db, token)
    with pytest.raises(service.AuthenticationError):
        service.create_access_token(db, user)


def test_invalid_tokens(db: Session, user: User) -> None:
    now = datetime.now(UTC)

    def token(**claims):
        return jwt.encode(claims, settings.jwt_secret, algorithm="HS256")

    tokens = [
        "bad",
        token(sub=str(user.id), exp=now - timedelta(seconds=1)),
        token(sub="abc", exp=now + timedelta(hours=1)),
        token(sub="9" * 100, exp=now + timedelta(hours=1)),
        token(sub="2147483647", exp=now + timedelta(hours=1)),
        token(sub=str(user.id)),
        token(sub=str(user.id), exp=[]),
        jwt.encode(
            {"sub": str(user.id), "exp": now + timedelta(hours=1)},
            "wrong-secret",
            algorithm="HS256",
        ),
    ]
    for value in tokens:
        with pytest.raises(service.AuthenticationError):
            service.get_user_from_token(db, value)


def test_missing_secret_fails_closed(
    db: Session, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "jwt_secret", None)
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        service.create_access_token(db, user)
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        service.get_user_from_token(db, "token")


def test_login_me_and_role_transition(auth_client: TestClient, db: Session, user: User) -> None:
    for credentials in [
        {"email": user.email, "password": "wrong"},
        {"email": "missing@example.com", "password": "wrong"},
    ]:
        assert auth_client.post("/api/v1/auth/login", json=credentials).status_code == 401
    response = auth_client.post(
        "/api/v1/auth/login", json={"email": user.email, "password": "correct-password"}
    )
    assert response.status_code == 200
    assert response.json()["token_type"] == "bearer"
    bearer = "Bearer " + response.json()["access_token"]
    me = auth_client.get("/api/v1/auth/me", headers={"Authorization": bearer})
    assert me.status_code == 200
    assert me.json()["id"] == user.id
    assert "password_hash" not in me.json()
    assert auth_client.get("/api/v1/auth/me", headers={"X-Role": "operator"}).status_code == 401
    db.add_all(
        [
            Notification(role=Role.OPERATOR, title="Operator", body="Message"),
            Notification(role=Role.MECHANIC, title="Mechanic", body="Message"),
        ]
    )
    db.flush()
    response = auth_client.get(
        "/api/v1/notifications", headers={"Authorization": bearer, "X-Role": "mechanic"}
    )
    titles = [item["title"] for item in response.json()]
    assert "Operator" in titles
    assert "Mechanic" not in titles
    response = auth_client.get("/api/v1/notifications", headers={"X-Role": "mechanic"})
    titles = [item["title"] for item in response.json()]
    assert "Mechanic" in titles
    assert "Operator" not in titles
    for authorization in ["Bearer invalid", "Basic abc", "Bearer", ""]:
        response = auth_client.get(
            "/api/v1/notifications", headers={"Authorization": authorization, "X-Role": "mechanic"}
        )
        assert response.status_code == 401
    user.is_active = False
    assert auth_client.get("/api/v1/auth/me", headers={"Authorization": bearer}).status_code == 401
    assert (
        auth_client.post(
            "/api/v1/auth/login", json={"email": user.email, "password": "correct-password"}
        ).status_code
        == 401
    )


def test_seed_adds_accounts_to_existing_fleet_without_overwriting(db: Session) -> None:
    seed(db, reset=True)
    users = list(db.scalars(select(User).where(User.email.like("%@demo.ro"))))
    assert {u.role for u in users} == set(Role)
    for user in users:
        assert PasswordHash.recommended().verify("DemoFleet123!", user.password_hash)
    first = users[0]
    first.full_name = "Changed"
    db.delete(users[1])
    db.flush()
    assert seed(db) == {}
    assert db.scalar(select(User).where(User.email == first.email)).full_name == "Changed"
    assert len(list(db.scalars(select(User).where(User.email.like("%@demo.ro"))))) == 4

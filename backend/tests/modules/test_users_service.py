from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi.testclient import TestClient
from pwdlib import PasswordHash
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import get_db
from app.core.deps import Role
from app.core.errors import ConflictError, InvalidDataError, NotFoundError
from app.main import app
from app.modules.notifications.models import Notification
from app.modules.users import service
from app.modules.users.models import User
from app.modules.users.schemas import UserCreate, UserUpdate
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
def fleet_manager(db: Session) -> User:
    manager = User(
        email="manager@example.com",
        full_name="Test Manager",
        role=Role.FLEET_MANAGER,
        password_hash="unused",
    )
    db.add(manager)
    db.flush()
    return manager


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
    token = service.create_access_token(user)
    claims = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    assert claims["sub"] == str(user.id)
    assert claims["role"] == "operator"
    assert claims["exp"] - claims["iat"] == 8 * 60 * 60
    assert service.get_user_from_token(db, token) == user
    user.is_active = False
    with pytest.raises(service.AuthenticationError):
        service.get_user_from_token(db, token)
    with pytest.raises(service.AuthenticationError):
        service.create_access_token(user)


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
    with pytest.raises(service.AuthNotConfiguredError, match="JWT_SECRET"):
        service.create_access_token(user)
    with pytest.raises(service.AuthNotConfiguredError, match="JWT_SECRET"):
        service.get_user_from_token(db, "token")


def test_missing_secret_says_so_instead_of_a_server_error(
    auth_client: TestClient, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "jwt_secret", None)
    response = auth_client.post(
        "/api/v1/auth/login", json={"email": user.email, "password": "correct-password"}
    )
    assert response.status_code == 503
    assert "JWT_SECRET" in response.json()["detail"]
    me = auth_client.get("/api/v1/auth/me", headers={"Authorization": "Bearer token"})
    assert me.status_code == 503


def test_startup_warns_when_the_secret_is_missing(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    from app.main import warn_if_auth_unconfigured

    monkeypatch.setattr(settings, "jwt_secret", None)
    with caplog.at_level("WARNING"):
        warn_if_auth_unconfigured()
    assert "JWT_SECRET" in caplog.text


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
    assert response.status_code == 401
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


def test_list_users_includes_inactive_accounts(
    db: Session, user: User, fleet_manager: User
) -> None:
    user.is_active = False
    db.flush()

    users = service.list_users(db)

    assert [account.id for account in users] == sorted(account.id for account in users)
    activation = {account.id: account.is_active for account in users}
    assert activation[user.id] is False
    assert activation[fleet_manager.id] is True


@pytest.fixture
def new_user() -> UserCreate:
    return UserCreate.model_validate(
        {
            "email": "  Person@Example.com  ",
            "full_name": "Test Account",
            "role": "mechanic",
            "password": " Initial password ",
        }
    )


def test_create_user_can_sign_in(db: Session, new_user: UserCreate) -> None:
    created = service.create_user(db, new_user)

    assert created.email == "person@example.com"
    assert created.full_name == new_user.full_name
    assert created.role == Role.MECHANIC
    assert created.is_active is True
    assert created.password_hash != new_user.password.get_secret_value()
    assert service.authenticate_user(db, " PERSON@example.com ", " Initial password ") == created


def test_create_user_rejects_duplicate_email_and_leaves_session_usable(
    db: Session, user: User, new_user: UserCreate
) -> None:
    existing_id = user.id
    db.commit()

    with pytest.raises(ConflictError, match="Email is already in use"):
        service.create_user(db, new_user)

    assert db.scalar(select(User.id).where(User.email == "person@example.com")) == existing_id
    created = service.create_user(db, new_user.model_copy(update={"email": "other@example.com"}))
    assert created.id != existing_id


def test_create_user_checks_the_normalized_email_length(db: Session, new_user: UserCreate) -> None:
    data = UserCreate.model_validate({**new_user.model_dump(), "email": f"{'İ' * 122}@example.com"})

    with pytest.raises(InvalidDataError, match="at most 254 characters"):
        service.create_user(db, data)


def test_create_user_propagates_unrelated_integrity_errors(
    db: Session, new_user: UserCreate, monkeypatch: pytest.MonkeyPatch
) -> None:
    error = IntegrityError(None, None, ValueError("unrelated integrity failure"))

    def fail_commit() -> None:
        raise error

    monkeypatch.setattr(db, "commit", fail_commit)

    with pytest.raises(IntegrityError) as caught:
        service.create_user(db, new_user)

    assert caught.value is error
    assert not db.new


def test_update_user_changes_apply_to_an_existing_token(
    db: Session, user: User, fleet_manager: User
) -> None:
    token = service.create_access_token(user)
    changes = UserUpdate(full_name="New Name", role=Role.MECHANIC)

    updated = service.update_user(db, user.id, changes, actor_id=fleet_manager.id)

    assert updated.full_name == "New Name"
    assert updated.role == Role.MECHANIC
    assert service.get_user_from_token(db, token).role == Role.MECHANIC

    inactive = service.update_user(
        db, user.id, UserUpdate(is_active=False), actor_id=fleet_manager.id
    )
    assert inactive.is_active is False
    assert inactive.role == Role.MECHANIC
    with pytest.raises(service.AuthenticationError):
        service.get_user_from_token(db, token)

    reactivated = service.update_user(
        db, user.id, UserUpdate(is_active=True), actor_id=fleet_manager.id
    )
    assert reactivated.is_active is True


@pytest.mark.parametrize("changes", [{"is_active": False}, {"role": "operator"}])
def test_update_user_rejects_self_deactivation_and_demotion(
    db: Session, fleet_manager: User, changes: dict[str, object]
) -> None:
    data = UserUpdate.model_validate({"full_name": "Should Stay Unchanged", **changes})

    with pytest.raises(ConflictError, match="You cannot change your own account status or role"):
        service.update_user(db, fleet_manager.id, data, actor_id=fleet_manager.id)

    assert fleet_manager.full_name == "Test Manager"
    assert fleet_manager.is_active is True
    assert fleet_manager.role == Role.FLEET_MANAGER


def test_update_user_allows_self_rename(db: Session, fleet_manager: User) -> None:
    data = UserUpdate(full_name="New Manager Name", role=Role.FLEET_MANAGER, is_active=True)

    updated = service.update_user(db, fleet_manager.id, data, actor_id=fleet_manager.id)

    assert updated.full_name == "New Manager Name"
    assert updated.role == Role.FLEET_MANAGER
    assert updated.is_active is True


@pytest.mark.parametrize(
    ("database_change", "self_patch"),
    [
        ({"role": Role.MECHANIC}, {"role": Role.FLEET_MANAGER}),
        ({"is_active": False}, {"is_active": True}),
    ],
)
def test_update_user_checks_current_values_when_the_account_is_already_loaded(
    db: Session,
    fleet_manager: User,
    database_change: dict[str, object],
    self_patch: dict[str, object],
) -> None:
    db.execute(
        update(User)
        .where(User.id == fleet_manager.id)
        .values(**database_change)
        .execution_options(synchronize_session=False)
    )
    assert fleet_manager.role == Role.FLEET_MANAGER
    assert fleet_manager.is_active is True

    data = UserUpdate.model_validate(self_patch)
    with pytest.raises(ConflictError, match="You cannot change your own account status or role"):
        service.update_user(db, fleet_manager.id, data, actor_id=fleet_manager.id)

    assert {field: getattr(fleet_manager, field) for field in database_change} == database_change


def test_update_user_rejects_missing_account(db: Session, fleet_manager: User) -> None:
    with pytest.raises(NotFoundError, match="User not found"):
        service.update_user(
            db, 2_147_483_647, UserUpdate(full_name="New Name"), actor_id=fleet_manager.id
        )

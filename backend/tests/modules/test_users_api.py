from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.core.deps import Role

USERS = "/api/v1/users"
AUTH = "/api/v1/auth"


@pytest.fixture
def account_payload() -> dict[str, str]:
    return {
        "email": f" {uuid4().hex}@Example.test ",
        "full_name": "New Account",
        "role": Role.FLEET_MANAGER.value,
        "password": "temporary-account-password",
    }


def test_fleet_manager_can_create_list_and_update_accounts(
    client: TestClient, account_payload: dict[str, str]
) -> None:
    created = client.post(USERS, json=account_payload)
    assert created.status_code == 201
    account = created.json()
    assert account == {
        "id": account["id"],
        "email": account_payload["email"].strip().lower(),
        "full_name": "New Account",
        "role": Role.FLEET_MANAGER.value,
        "is_active": True,
        "created_at": account["created_at"],
    }
    assert account["created_at"]

    login = client.post(
        f"{AUTH}/login",
        json={"email": account_payload["email"], "password": account_payload["password"]},
    )
    assert login.status_code == 200
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    listing = client.get(USERS, headers=headers)
    assert listing.status_code == 200
    assert account in listing.json()

    url = f"{USERS}/{account['id']}"
    changes = {"full_name": "Updated Account", "role": Role.MECHANIC.value}
    updated = client.patch(url, json=changes)
    assert updated.status_code == 200
    assert updated.json() == {**account, **changes}
    assert client.get(f"{AUTH}/me", headers=headers).json()["role"] == Role.MECHANIC.value
    assert (
        client.get(USERS, headers={**headers, "X-Role": Role.FLEET_MANAGER.value}).status_code
        == 403
    )

    deactivated = client.patch(url, json={"is_active": False})
    assert deactivated.status_code == 200
    assert deactivated.json() == {**account, **changes, "is_active": False}
    assert client.get(USERS, headers=headers).status_code == 401
    assert deactivated.json() in client.get(USERS).json()


def test_duplicate_email_returns_conflict(
    client: TestClient, account_payload: dict[str, str]
) -> None:
    assert client.post(USERS, json=account_payload).status_code == 201

    duplicate = {**account_payload, "email": account_payload["email"].strip().upper()}
    response = client.post(USERS, json=duplicate)

    assert response.status_code == 409
    assert response.json() == {"detail": "Email is already in use"}


@pytest.mark.parametrize("changes", [{"is_active": False}, {"role": Role.OPERATOR.value}])
def test_fleet_manager_cannot_deactivate_or_demote_themselves(
    client: TestClient, changes: dict[str, object]
) -> None:
    me = client.get(f"{AUTH}/me").json()
    response = client.patch(f"{USERS}/{me['id']}", json={"full_name": "Unapplied Name", **changes})

    assert response.status_code == 409
    assert client.get(f"{AUTH}/me").json() == me


def test_updating_a_missing_user_returns_not_found(client: TestClient) -> None:
    response = client.patch(f"{USERS}/2147483647", json={"full_name": "New Name"})

    assert response.status_code == 404
    assert response.json() == {"detail": "User not found"}


@pytest.mark.parametrize("changes", [{"is_active": None}, {"actor_id": 123}])
def test_invalid_account_update_returns_validation_error(
    client: TestClient, changes: dict[str, object]
) -> None:
    me = client.get(f"{AUTH}/me").json()
    response = client.patch(f"{USERS}/{me['id']}", json=changes)

    assert response.status_code == 422
    assert client.get(f"{AUTH}/me").json() == me


@pytest.mark.parametrize("invalid_body", [False, True])
def test_account_validation_error_keeps_the_initial_password_private(
    client: TestClient, account_payload: dict[str, str], invalid_body: bool
) -> None:
    if invalid_body:
        payload: object = [account_payload]
    else:
        payload = {**account_payload, "password": account_payload["password"] * 50}

    response = client.post(USERS, json=payload)

    assert response.status_code == 422
    assert account_payload["password"] not in response.text
    assert set(response.json()["detail"][0]) == {"loc", "msg", "type"}

import pytest
from pydantic import ValidationError

from app.core.deps import Role
from app.modules.users.schemas import UserCreate, UserResponse, UserUpdate


def test_create_user_request() -> None:
    data = UserCreate.model_validate(
        {
            "email": "  Person@example.com  ",
            "full_name": "  Test Person  ",
            "role": "operator",
            "password": " initial password ",
        }
    )

    assert data.email == "Person@example.com"
    assert data.full_name == "Test Person"
    assert data.role == Role.OPERATOR
    assert data.password.get_secret_value() == " initial password "
    assert UserCreate.model_json_schema()["properties"]["password"]["writeOnly"] is True
    assert set(UserResponse.model_fields) == {
        "id",
        "email",
        "full_name",
        "role",
        "is_active",
        "created_at",
    }


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("email", "person"),
        ("email", "person@example.com@example.com"),
        ("email", "person\x00@example.com"),
        ("email", f"{'a' * 255}@example.com"),
        ("full_name", "   "),
        ("full_name", "a" * 201),
        ("role", "admin"),
        ("password", ""),
        ("password", "a" * 1025),
        ("is_active", False),
    ],
)
def test_create_rejects_invalid_fields(field: str, value: object) -> None:
    payload: dict[str, object] = {
        "email": "person@example.com",
        "full_name": "Test Person",
        "role": "operator",
        "password": "initial-password",
    }
    payload[field] = value

    with pytest.raises(ValidationError) as error:
        UserCreate.model_validate(payload)

    assert error.value.errors()[0]["loc"] == (field,)


def test_update_distinguishes_omitted_fields_from_false() -> None:
    assert UserUpdate().model_dump(exclude_unset=True) == {}
    update = UserUpdate.model_validate({"full_name": " New Name ", "is_active": False})
    assert update.model_dump(exclude_unset=True) == {"full_name": "New Name", "is_active": False}


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("full_name", None),
        ("full_name", "  "),
        ("full_name", "Test\x00 Name"),
        ("role", None),
        ("role", "admin"),
        ("is_active", None),
        ("is_active", "false"),
        ("email", "other@example.com"),
        ("password", "new-password"),
    ],
)
def test_update_rejects_invalid_fields(field: str, value: object) -> None:
    with pytest.raises(ValidationError) as error:
        UserUpdate.model_validate({field: value})

    assert {detail["loc"][0] for detail in error.value.errors()} == {field}

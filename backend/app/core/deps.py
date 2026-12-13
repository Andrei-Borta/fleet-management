from collections.abc import Callable
from enum import StrEnum
from typing import TYPE_CHECKING, Annotated, Any

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.core.db import get_db


class Role(StrEnum):
    SITE_MANAGER = "site_manager"
    FLEET_MANAGER = "fleet_manager"
    MECHANIC = "mechanic"
    OPERATOR = "operator"


DbSession = Annotated[Session, Depends(get_db)]


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid credentials or access token",
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_optional_user(db: DbSession, authorization: Annotated[str | None, Header()] = None) -> Any:
    if authorization is None:
        return None
    parts = authorization.split()
    if len(parts) != 2 or parts[0].lower() != "bearer":
        raise _unauthorized()
    from app.modules.users.service import AuthenticationError, get_user_from_token

    try:
        return get_user_from_token(db, parts[1])
    except AuthenticationError as exc:
        raise _unauthorized() from exc


def get_current_user(user: Annotated[Any, Depends(get_optional_user)]) -> Any:
    if user is None:
        raise _unauthorized()
    return user


def get_role(user: Annotated[Any, Depends(get_current_user)]) -> Role:
    return user.role


def require_roles(*roles: Role) -> Callable[[Role], Role]:
    """Require an authenticated user whose current role is among the allowed roles."""

    def check_role(role: Annotated[Role, Depends(get_role)]) -> Role:
        if role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions"
            )
        return role

    return check_role


if TYPE_CHECKING:
    # Typed for editors and type checkers; at runtime the users module would import this one back.
    from app.modules.users.models import User

    CurrentUser = Annotated[User, Depends(get_current_user)]
else:
    CurrentUser = Annotated[Any, Depends(get_current_user)]
CurrentRole = Annotated[Role, Depends(get_role)]

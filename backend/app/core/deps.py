from enum import StrEnum
from typing import Annotated, Any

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


def get_role(
    user: Annotated[Any, Depends(get_optional_user)],
    x_role: Annotated[str, Header()] = Role.FLEET_MANAGER,
) -> Role:
    if user is not None:
        return user.role
    try:
        return Role(x_role)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid X-Role header") from exc


CurrentUser = Annotated[Any, Depends(get_current_user)]
CurrentRole = Annotated[Role, Depends(get_role)]

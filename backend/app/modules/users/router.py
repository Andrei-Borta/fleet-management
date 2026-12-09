from collections.abc import Callable, Coroutine
from typing import Any

from fastapi import APIRouter, Depends, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute

from app.core.deps import CurrentUser, DbSession, Role, require_roles
from app.modules.users import service
from app.modules.users.schemas import UserCreate, UserResponse, UserUpdate


class UserAdministrationRoute(APIRoute):
    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handle = super().get_route_handler()

        async def handler(request: Request) -> Response:
            try:
                return await handle(request)
            except RequestValidationError as exc:
                # Validation errors can contain the submitted initial password.
                errors = [
                    {key: error[key] for key in ("loc", "msg", "type")} for error in exc.errors()
                ]
                raise RequestValidationError(errors) from None

        return handler


router = APIRouter(
    prefix="/users",
    tags=["users"],
    dependencies=[Depends(require_roles(Role.FLEET_MANAGER))],
    route_class=UserAdministrationRoute,
)


@router.get("", response_model=list[UserResponse])
def list_users(db: DbSession) -> list[UserResponse]:
    return [UserResponse.model_validate(user) for user in service.list_users(db)]


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def create_user(db: DbSession, data: UserCreate) -> UserResponse:
    return UserResponse.model_validate(service.create_user(db, data))


@router.patch("/{user_id}", response_model=UserResponse)
def update_user(db: DbSession, user_id: int, data: UserUpdate, actor: CurrentUser) -> UserResponse:
    return UserResponse.model_validate(service.update_user(db, user_id, data, actor_id=actor.id))

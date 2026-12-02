from fastapi import APIRouter

from app.core.deps import CurrentUser, DbSession, _unauthorized
from app.modules.users import service
from app.modules.users.schemas import LoginRequest, TokenResponse, UserResponse

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=TokenResponse)
def login(data: LoginRequest, db: DbSession) -> TokenResponse:
    try:
        user = service.authenticate_user(db, data.email, data.password)
        return TokenResponse(access_token=service.create_access_token(db, user))
    except service.AuthenticationError as exc:
        raise _unauthorized() from exc


@router.get("/me", response_model=UserResponse)
def me(user: CurrentUser) -> UserResponse:
    return UserResponse.model_validate(user)

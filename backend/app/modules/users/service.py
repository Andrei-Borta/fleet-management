from datetime import UTC, datetime, timedelta

import jwt
from psycopg.errors import UniqueViolation
from pwdlib import PasswordHash
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import ConflictError, InvalidDataError, NotFoundError
from app.modules.users.models import User
from app.modules.users.schemas import MAX_EMAIL_LENGTH, UserCreate, UserUpdate

_passwords = PasswordHash.recommended()
_dummy_hash = _passwords.hash("invalid-user-placeholder")


class AuthenticationError(Exception):
    """Credentials or access token are invalid."""


def _normalize_email(email: str) -> str:
    return email.strip().lower()


def authenticate_user(db: Session, email: str, password: str) -> User:
    user = db.scalar(select(User).where(User.email == _normalize_email(email)))
    valid = _passwords.verify(password, user.password_hash if user else _dummy_hash)
    if not user or not valid or not user.is_active:
        raise AuthenticationError()
    return user


def create_access_token(db: Session, user: User) -> str:
    if not user.is_active:
        raise AuthenticationError()
    if not settings.jwt_secret:
        raise RuntimeError("JWT_SECRET must be configured before using authentication")
    now = datetime.now(UTC)
    return jwt.encode(
        {"sub": str(user.id), "role": user.role.value, "iat": now, "exp": now + timedelta(hours=8)},
        settings.jwt_secret,
        algorithm="HS256",
    )


def get_user_from_token(db: Session, token: str) -> User:
    if not settings.jwt_secret:
        raise RuntimeError("JWT_SECRET must be configured before using authentication")
    try:
        claims = jwt.decode(
            token, settings.jwt_secret, algorithms=["HS256"], options={"require": ["sub", "exp"]}
        )
        subject = claims["sub"]
        if not isinstance(subject, str) or not subject.isascii() or not subject.isdecimal():
            raise AuthenticationError()
        if len(subject) > 10 or not 1 <= int(subject) <= 2147483647:
            raise AuthenticationError()
        user = db.get(User, int(subject))
    except (jwt.InvalidTokenError, TypeError, ValueError, OverflowError) as exc:
        raise AuthenticationError() from exc
    if not user or not user.is_active:
        raise AuthenticationError()
    return user


def list_users(db: Session) -> list[User]:
    return list(db.scalars(select(User).order_by(User.id)))


def create_user(db: Session, data: UserCreate) -> User:
    email = _normalize_email(data.email)
    if len(email) > MAX_EMAIL_LENGTH:
        raise InvalidDataError(
            f"Email must be at most {MAX_EMAIL_LENGTH} characters after lowercasing"
        )

    user = User(
        email=email,
        full_name=data.full_name,
        role=data.role,
        password_hash=_passwords.hash(data.password.get_secret_value()),
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if (
            isinstance(exc.orig, UniqueViolation)
            and exc.orig.diag.constraint_name == "ix_users_email"
        ):
            raise ConflictError("Email is already in use") from exc
        raise
    db.refresh(user)
    return user


def update_user(db: Session, user_id: int, data: UserUpdate, *, actor_id: int) -> User:
    user = db.get(User, user_id, with_for_update=True, populate_existing=True)
    if user is None:
        raise NotFoundError("User not found")
    if user_id == actor_id and (
        (data.is_active is not None and data.is_active != user.is_active)
        or (data.role is not None and data.role != user.role)
    ):
        raise ConflictError("You cannot change your own account status or role")

    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(user, field, value)
    db.commit()
    db.refresh(user)
    return user

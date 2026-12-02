from datetime import UTC, datetime, timedelta

import jwt
from pwdlib import PasswordHash
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.modules.users.models import User

_passwords = PasswordHash.recommended()
_dummy_hash = _passwords.hash("invalid-user-placeholder")


class AuthenticationError(Exception):
    """Credentials or access token are invalid."""


def authenticate_user(db: Session, email: str, password: str) -> User:
    user = db.scalar(select(User).where(User.email == email.strip().lower()))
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

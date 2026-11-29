"""Shared authentication/session dependencies for FastAPI routers."""

from fastapi import Cookie, Depends, Header, HTTPException, Response, status
from itsdangerous import BadSignature, URLSafeSerializer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models.user import User

COOKIE_NAME = "trip_plus_uid"


def _serializer() -> URLSafeSerializer:
    return URLSafeSerializer(get_settings().session_secret, salt="trip-plus-session")


def set_session_cookie(response: Response, user_id: str) -> None:
    """Sign and attach the HTTP-only session cookie."""
    settings = get_settings()
    is_https = settings.backend_url.lower().startswith("https://")
    token = _serializer().dumps(user_id)
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="none" if is_https else "lax",
        secure=is_https,
        max_age=60 * 60 * 24 * 30,
    )


def _decode_session_cookie(token: str | None) -> str | None:
    if not token:
        return None
    try:
        return _serializer().loads(token)
    except BadSignature:
        return None


async def get_current_user(
    db: AsyncSession = Depends(get_db),
    trip_plus_uid: str | None = Cookie(default=None),
    x_user_id: str | None = Header(default=None),
) -> User:
    """Resolve current user from signed cookie or X-User-Id header."""
    user_id = _decode_session_cookie(trip_plus_uid) or x_user_id
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated. Connect Google or activate Demo Mode.",
        )

    stmt = select(User).where(User.id == user_id)
    user = (await db.execute(stmt)).scalars().first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User session not found.",
        )
    return user

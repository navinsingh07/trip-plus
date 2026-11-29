"""Google OAuth2 login and callback endpoints."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models.user import User
from app.routers.deps import set_session_cookie
from app.schemas.auth import GoogleLoginResponse
from app.services.gmail_service import create_google_auth_url, exchange_code_for_user_info

router = APIRouter(prefix="/auth/google", tags=["auth"])


@router.get("/login", response_model=GoogleLoginResponse)
async def google_login() -> GoogleLoginResponse:
    """Return the Google OAuth2 consent URL requesting gmail.readonly."""
    settings = get_settings()
    if not settings.google_client_id or not settings.google_client_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google OAuth is not configured on the server. Use Demo Mode or set GOOGLE_CLIENT_ID/SECRET.",
        )
    return GoogleLoginResponse(auth_url=create_google_auth_url())


@router.get("/callback")
async def google_callback(
    code: str = Query(...),
    db: AsyncSession = Depends(get_db),
) -> RedirectResponse:
    """Exchange OAuth code for tokens, upsert user, set session cookie, and redirect."""
    settings = get_settings()
    try:
        info = exchange_code_for_user_info(code)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"OAuth token exchange failed: {exc}",
        ) from exc

    stmt = select(User).where(User.email == info["email"])
    user = (await db.execute(stmt)).scalars().first()

    if user is None:
        user = User(
            email=info["email"],
            name=info.get("name"),
            is_demo=False,
            access_token=info["access_token"],
            refresh_token=info.get("refresh_token"),
            token_expiry=info.get("token_expiry"),
        )
        db.add(user)
    else:
        user.is_demo = False
        user.name = info.get("name") or user.name
        user.access_token = info["access_token"]
        if info.get("refresh_token"):
            user.refresh_token = info["refresh_token"]
        user.token_expiry = info.get("token_expiry")

    await db.commit()
    await db.refresh(user)

    redirect = RedirectResponse(
        url=f"{settings.frontend_url}/dashboard?synced=pending",
        status_code=status.HTTP_302_FOUND,
    )
    set_session_cookie(redirect, user.id)
    return redirect

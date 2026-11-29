"""Demo Mode seeding endpoint."""

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.routers.deps import set_session_cookie
from app.services.demo_service import seed_demo_data

router = APIRouter(prefix="/api/demo", tags=["demo"])


class DemoSeedRequest(BaseModel):
    reset_existing: bool = True


class DemoSeedResponse(BaseModel):
    user_id: str
    email: str
    trips_created: int
    bookings_created: int


@router.post("/seed", response_model=DemoSeedResponse)
async def seed_demo(
    response: Response,
    payload: DemoSeedRequest | None = None,
    db: AsyncSession = Depends(get_db),
) -> DemoSeedResponse:
    """Seed realistic Indian travel data and attach Demo Mode session cookie."""
    reset = payload.reset_existing if payload else True
    user, trips_count, bookings_count = await seed_demo_data(db, reset_existing=reset)
    set_session_cookie(response, user.id)
    return DemoSeedResponse(
        user_id=user.id,
        email=user.email,
        trips_created=trips_count,
        bookings_created=bookings_count,
    )

"""Trip members and invite-link join endpoints."""

import random
from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.trip import Trip
from app.models.trip_member import MemberRole, TripMember
from app.models.user import User
from app.routers.deps import get_current_user, set_session_cookie
from app.schemas.trip import TripMemberResponse

router = APIRouter(prefix="/api", tags=["members"])

AVATAR_PALETTE = [
    "#0284C7",
    "#EC4899",
    "#10B981",
    "#8B5CF6",
    "#F59E0B",
    "#06B6D4",
]


class AddMemberRequest(BaseModel):
    name: str
    email: str | None = None


class JoinByInviteRequest(BaseModel):
    name: str
    email: str | None = None


class JoinByInviteResponse(BaseModel):
    trip_id: str
    trip_title: str
    member: TripMemberResponse


class MemberIdDocRequest(BaseModel):
    id_doc_name: str
    id_doc_type: str = "PASSPORT"
    id_doc_url: str


@router.post(
    "/trips/{trip_id}/members/{member_id}/id-doc",
    response_model=TripMemberResponse,
)
async def upload_member_id_doc(
    trip_id: str,
    member_id: str,
    payload: MemberIdDocRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TripMemberResponse:
    """Attach or update a member's Passport / Aadhaar / ID card document."""
    trip = (
        await db.execute(select(Trip).where(Trip.id == trip_id, Trip.user_id == user.id))
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")

    member = (
        await db.execute(
            select(TripMember).where(
                TripMember.id == member_id, TripMember.trip_id == trip_id
            )
        )
    ).scalars().first()
    if not member:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found.")

    member.id_doc_name = payload.id_doc_name.strip()[:180]
    member.id_doc_type = payload.id_doc_type.strip().upper()[:64]
    member.id_doc_url = payload.id_doc_url
    await db.commit()
    await db.refresh(member)
    return TripMemberResponse.model_validate(member)


@router.get("/trips/{trip_id}/members", response_model=list[TripMemberResponse])
async def list_trip_members(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[TripMemberResponse]:
    """List all members in a trip."""
    trip = (
        await db.execute(select(Trip).where(Trip.id == trip_id, Trip.user_id == user.id))
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")

    members = (
        await db.execute(
            select(TripMember)
            .where(TripMember.trip_id == trip_id)
            .order_by(TripMember.joined_at.asc())
        )
    ).scalars().all()
    return [TripMemberResponse.model_validate(m) for m in members]


@router.post("/trips/{trip_id}/members", response_model=TripMemberResponse)
async def add_trip_member(
    trip_id: str,
    payload: AddMemberRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TripMemberResponse:
    """Quick-add a friend to a trip without requiring Google OAuth."""
    trip = (
        await db.execute(select(Trip).where(Trip.id == trip_id, Trip.user_id == user.id))
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")

    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Name is required.")

    member = TripMember(
        trip_id=trip_id,
        name=clean_name,
        email=payload.email.strip() if payload.email else None,
        avatar_color=random.choice(AVATAR_PALETTE),
        role=MemberRole.MEMBER,
    )
    db.add(member)
    await db.commit()
    await db.refresh(member)
    return TripMemberResponse.model_validate(member)


@router.post("/join/{invite_code}", response_model=JoinByInviteResponse)
async def join_trip_by_invite(
    invite_code: str,
    payload: JoinByInviteRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> JoinByInviteResponse:
    """Allow a friend to join a trip via its invite code without Google OAuth."""
    trip = (
        await db.execute(select(Trip).where(Trip.invite_code == invite_code))
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invalid invite link.")

    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Name is required.")

    member = TripMember(
        trip_id=trip.id,
        name=clean_name,
        email=payload.email.strip() if payload.email else None,
        avatar_color=random.choice(AVATAR_PALETTE),
        role=MemberRole.MEMBER,
    )
    db.add(member)
    await db.commit()
    await db.refresh(member)

    # Grant access to the trip workspace session cookie so the friend can view/chat immediately
    set_session_cookie(response, trip.user_id)

    return JoinByInviteResponse(
        trip_id=trip.id,
        trip_title=trip.title,
        member=TripMemberResponse.model_validate(member),
    )

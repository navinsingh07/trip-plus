"""Booking-level endpoints including Groq delay/late-check-in email drafter."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models.booking import Booking
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.llm import DraftEmailRequest, DraftEmailResponse
from app.services.groq_service import draft_booking_email

router = APIRouter(prefix="/api/bookings", tags=["bookings"])


def _template_fallback_draft(booking: Booking, req: DraftEmailRequest) -> DraftEmailResponse:
    """Fallback template when GROQ_API_KEY is not set in local/demo environments."""
    delay_text = f" by approximately {req.delay_minutes} minutes" if req.delay_minutes else ""
    ref = booking.pnr or booking.booking_ref or "N/A"
    note = f"\n\nAdditional context: {req.custom_note}" if req.custom_note else ""

    if req.scenario == "LATE_CHECKIN":
        subject = f"Late Check-in Request — {booking.operator} (Ref: {ref})"
        body = (
            f"Dear {booking.operator} Front Desk,\n\n"
            f"I am writing regarding my confirmed reservation (Ref: {ref}) for {booking.destination} "
            f"scheduled for {booking.departure_at.strftime('%d %b %Y, %I:%M %p')}. "
            f"My arrival will be delayed{delay_text}. Kindly hold my room and confirm late check-in.{note}\n\n"
            f"Thank you,\n[Your Name]"
        )
        hint = "Hotel Front Desk"
    elif req.scenario == "CANCELLATION_INQUIRY":
        subject = f"Cancellation & Refund Inquiry — PNR {ref}"
        body = (
            f"Dear {booking.operator} Support,\n\n"
            f"I would like to inquire about cancellation charges and refund timelines for my booking "
            f"(PNR/Ref: {ref}) on {booking.departure_at.strftime('%d %b %Y')}.{note}\n\n"
            f"Regards,\n[Your Name]"
        )
        hint = f"{booking.operator} Support"
    else:
        subject = f"Delayed Arrival Notice — {booking.operator} (PNR: {ref})"
        body = (
            f"Dear {booking.operator} Team,\n\n"
            f"I am scheduled to travel on {booking.departure_at.strftime('%d %b %Y, %I:%M %p')} "
            f"(PNR/Ref: {ref}) and may arrive late{delay_text}. Please let me know the boarding/re-accommodation options.{note}\n\n"
            f"Thank you,\n[Your Name]"
        )
        hint = f"{booking.operator} Support"

    return DraftEmailResponse(
        booking_id=booking.id,
        subject=subject,
        body=body,
        recipient_hint=hint,
    )


@router.post("/{booking_id}/draft-email", response_model=DraftEmailResponse)
async def create_email_draft(
    booking_id: str,
    req: DraftEmailRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DraftEmailResponse:
    """Draft a polite delay or late check-in email for a specific booking."""
    stmt = select(Booking).where(Booking.id == booking_id, Booking.user_id == user.id)
    booking = (await db.execute(stmt)).scalars().first()
    if not booking:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking not found.",
        )

    settings = get_settings()
    if not settings.groq_api_key:
        return _template_fallback_draft(booking, req)

    try:
        return await draft_booking_email(booking, req)
    except Exception:
        return _template_fallback_draft(booking, req)

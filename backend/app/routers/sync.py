"""Gmail sync and Groq extraction pipeline endpoint."""

from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.booking import Booking, BookingStatus
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.sync import SyncResponse
from app.services.clustering_service import match_and_cancel_booking, recluster_user_trips
from app.services.gmail_service import fetch_candidate_travel_emails
from app.services.groq_service import extract_booking_from_text

router = APIRouter(prefix="/api", tags=["sync"])


@router.post("/sync", response_model=SyncResponse)
async def sync_gmail_bookings(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SyncResponse:
    """Scan Gmail for travel confirmations, extract via Groq, and cluster into trips."""
    if user.is_demo:
        trips_count = await recluster_user_trips(db, user.id)
        now = datetime.now(timezone.utc)
        user.last_synced_at = now
        await db.commit()
        return SyncResponse(
            status="completed",
            emails_scanned=0,
            new_bookings_extracted=0,
            cancellations_matched=0,
            trips_clustered=trips_count,
            last_synced_at=now,
        )

    if not user.access_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google OAuth token missing. Please reconnect Gmail.",
        )

    existing_stmt = select(Booking.source_email_id).where(
        Booking.user_id == user.id,
        Booking.source_email_id.is_not(None),
    )
    existing_ids = {row for row in (await db.execute(existing_stmt)).scalars().all() if row}

    messages = fetch_candidate_travel_emails(user, existing_ids)
    new_bookings = 0
    cancellations_matched = 0

    for msg in messages:
        extracted = await extract_booking_from_text(msg.envelope_text)
        if not extracted.is_travel_booking or not extracted.mode or not extracted.departure_at:
            continue

        if extracted.is_cancellation or extracted.status == BookingStatus.CANCELLED:
            matched = await match_and_cancel_booking(db, user.id, extracted)
            if matched:
                cancellations_matched += 1
                continue

        try:
            dep_dt = datetime.fromisoformat(extracted.departure_at)
        except ValueError:
            continue

        arr_dt = None
        if extracted.arrival_at:
            try:
                arr_dt = datetime.fromisoformat(extracted.arrival_at)
            except ValueError:
                arr_dt = None

        qr = extracted.qr_payload or (
            f"TRIP+|{extracted.mode.value}|{extracted.pnr or 'N/A'}|"
            f"{extracted.operator or 'Operator'}|{extracted.departure_at}"
        )

        booking = Booking(
            user_id=user.id,
            mode=extracted.mode,
            status=extracted.status or BookingStatus.CONFIRMED,
            operator=extracted.operator or "Travel Operator",
            pnr=extracted.pnr,
            booking_ref=extracted.booking_ref,
            origin=extracted.origin,
            destination=extracted.destination or "Destination",
            boarding_point=extracted.boarding_point,
            departure_at=dep_dt,
            arrival_at=arr_dt,
            seat_or_room=extracted.seat_or_room,
            gate_or_platform=extracted.gate_or_platform,
            amount=extracted.amount,
            currency=extracted.currency or "INR",
            emergency_helpline=extracted.emergency_helpline,
            qr_payload=qr,
            source_email_id=msg.message_id,
        )
        db.add(booking)
        new_bookings += 1

    await db.flush()
    trips_count = await recluster_user_trips(db, user.id)
    now = datetime.now(timezone.utc)
    user.last_synced_at = now
    await db.commit()

    return SyncResponse(
        status="completed",
        emails_scanned=len(messages),
        new_bookings_extracted=new_bookings,
        cancellations_matched=cancellations_matched,
        trips_clustered=trips_count,
        last_synced_at=now,
    )

"""Manual PDF / pasted email ingestion endpoint using the live Groq pipeline."""

import base64
import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Response, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.booking import Booking, BookingStatus
from app.models.user import User
from app.routers.deps import _decode_session_cookie, set_session_cookie
from app.services.clustering_service import match_and_cancel_booking, recluster_user_trips
from app.services.groq_service import extract_booking_from_text
from app.services.parser_service import build_llm_envelope, extract_pdf_text

router = APIRouter(prefix="/api", tags=["ingest"])

GUEST_EMAIL = "guest@tripplus.local"


class IngestTicketRequest(BaseModel):
    """Payload containing pasted email text and/or base64-encoded PDF bytes."""

    raw_text: str | None = None
    pdf_base64: str | None = None
    filename: str | None = None


class IngestTicketResponse(BaseModel):
    """Result of live Groq extraction and clustering."""

    status: str
    action: str
    operator: str | None = None
    pnr: str | None = None
    mode: str | None = None
    trips_clustered: int


async def _resolve_or_create_guest_user(
    db: AsyncSession,
    trip_plus_uid: str | None,
    x_user_id: str | None,
) -> User:
    user_id = _decode_session_cookie(trip_plus_uid) or x_user_id
    if user_id:
        user = (await db.execute(select(User).where(User.id == user_id))).scalars().first()
        if user:
            return user

    guest = (await db.execute(select(User).where(User.email == GUEST_EMAIL))).scalars().first()
    if guest is None:
        guest = User(
            email=GUEST_EMAIL,
            name="Guest Workspace",
            is_demo=True,
            last_synced_at=datetime.now(timezone.utc),
        )
        db.add(guest)
        await db.flush()
    return guest


@router.post("/ingest", response_model=IngestTicketResponse)
async def ingest_ticket(
    payload: IngestTicketRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
    trip_plus_uid: str | None = Cookie(default=None),
    x_user_id: str | None = Header(default=None),
) -> IngestTicketResponse:
    """Extract a travel booking from an uploaded PDF or pasted confirmation text via Groq."""
    if not (payload.raw_text and payload.raw_text.strip()) and not payload.pdf_base64:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide either a PDF file or pasted booking confirmation text.",
        )

    pdf_texts: list[str] = []
    if payload.pdf_base64:
        try:
            b64_data = payload.pdf_base64.split(",", 1)[-1]
            pdf_bytes = base64.b64decode(b64_data)
            extracted_pdf = extract_pdf_text(pdf_bytes)
            if extracted_pdf:
                pdf_texts.append(extracted_pdf)
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Could not decode PDF attachment: {exc}",
            ) from exc

    envelope = build_llm_envelope(
        subject=payload.filename or "Uploaded Ticket Confirmation",
        sender="manual-upload",
        email_date=datetime.now(timezone.utc).isoformat(),
        plain_body=payload.raw_text or "",
        html_body="",
        pdf_texts=pdf_texts,
    )

    try:
        extracted = await extract_booking_from_text(envelope)
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Trip+ extraction failed: {exc}",
        ) from exc

    if not extracted.is_travel_booking or not extracted.mode or not extracted.departure_at:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No valid Flight, Bus, Train, or Hotel booking was detected in that input.",
        )

    user = await _resolve_or_create_guest_user(db, trip_plus_uid, x_user_id)
    set_session_cookie(response, user.id)

    action = "created"
    if extracted.is_cancellation or extracted.status == BookingStatus.CANCELLED:
        matched = await match_and_cancel_booking(db, user.id, extracted)
        if matched:
            action = "cancelled"
            trips_count = await recluster_user_trips(db, user.id)
            return IngestTicketResponse(
                status="completed",
                action=action,
                operator=matched.operator,
                pnr=matched.pnr,
                mode=matched.mode.value,
                trips_clustered=trips_count,
            )

    try:
        dep_dt = datetime.fromisoformat(extracted.departure_at)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Could not parse departure timestamp: {extracted.departure_at}",
        ) from exc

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
        source_email_id=f"upload-{uuid.uuid4()}",
    )
    db.add(booking)
    await db.flush()

    trips_count = await recluster_user_trips(db, user.id)
    user.last_synced_at = datetime.now(timezone.utc)
    await db.commit()

    return IngestTicketResponse(
        status="completed",
        action=action,
        operator=booking.operator,
        pnr=booking.pnr,
        mode=booking.mode.value,
        trips_clustered=trips_count,
    )

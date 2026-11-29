"""Trips query, Groq Date-Aware Trip Planner, and Post-Creation Date Sync endpoints."""

import json
from datetime import date, datetime, timedelta, timezone
from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Query, Response, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.models.booking import Booking, BookingMode, BookingStatus
from app.models.chat_message import ChatMessage, ChatSenderType
from app.models.schedule_item import ScheduleItem, ScheduleItemType
from app.models.trip import Trip, TripStatus
from app.models.trip_member import MemberRole, TripMember
from app.models.user import User
from app.routers.deps import _decode_session_cookie, get_current_user, set_session_cookie
from app.schemas.auth import UserSummary
from app.schemas.llm import PlannedDaySlot, TripPlanRequest, UpdateTripDatesRequest
from app.schemas.trip import (
    BookingResponse,
    ScheduleItemResponse,
    TripMemberResponse,
    TripResponse,
    TripsListResponse,
)
from app.services.clustering_service import (
    _attach_booking_to_planned_trip,
    match_and_cancel_booking,
    recluster_user_trips,
)
from app.services.gmail_service import fetch_candidate_travel_emails
from app.services.groq_service import extract_booking_from_text, generate_date_aware_trip_plan

router = APIRouter(prefix="/api/trips", tags=["trips"])

GUEST_EMAIL = "guest@tripplus.local"

SLOT_TIME_MAP = {
    "MORNING": "09:00:00",
    "AFTERNOON": "14:00:00",
    "EVENING": "18:00:00",
    "NIGHT": "21:00:00",
}


def _compute_status(start_dt: datetime | None, end_dt: datetime | None) -> TripStatus:
    if start_dt is None or end_dt is None:
        return TripStatus.DRAFT_UNDATED
    now = datetime.now(timezone.utc)
    if now < start_dt:
        return TripStatus.UPCOMING
    if start_dt <= now <= end_dt:
        return TripStatus.ACTIVE
    return TripStatus.PAST


def _default_checklist(is_international: bool) -> list[dict]:
    items = [
        {"id": "chk-id", "label": "Government ID / Passport", "done": False},
        {"id": "chk-power", "label": "Power Bank & Universal Adapter", "done": False},
        {"id": "chk-meds", "label": "Personal Meds & First-Aid", "done": False},
    ]
    if is_international:
        items.insert(0, {"id": "chk-visa", "label": "Printed e-Visa & Passport Copy", "done": False})
        items.insert(1, {"id": "chk-ins", "label": "Travel Insurance Policy PDF", "done": False})
        items.append({"id": "chk-fx", "label": "Forex Card / Local Currency", "done": False})
    return items


class BatchScheduleRequest(BaseModel):
    items: list[PlannedDaySlot]


class UpdateChecklistRequest(BaseModel):
    items: list[dict]


def _serialize_trip(
    t: Trip,
    include_cancelled: bool = False,
    draft_suggestions: list[PlannedDaySlot] | None = None,
) -> TripResponse:
    bookings = [
        BookingResponse.model_validate(b)
        for b in t.bookings
        if include_cancelled or b.status != BookingStatus.CANCELLED
    ]
    try:
        checklist = json.loads(t.checklist_json or "[]")
    except json.JSONDecodeError:
        checklist = []
    if not checklist:
        checklist = _default_checklist(t.is_international)

    resolved_drafts: list[PlannedDaySlot] = []
    if draft_suggestions is not None:
        resolved_drafts = draft_suggestions
    else:
        try:
            raw_drafts = json.loads(getattr(t, "draft_suggestions_json", "[]") or "[]")
            resolved_drafts = [PlannedDaySlot.model_validate(d) for d in raw_drafts]
        except Exception:
            resolved_drafts = []

    return TripResponse(
        id=t.id,
        title=t.title,
        origin_city=t.origin_city,
        destination_city=t.destination_city,
        is_international=t.is_international,
        start_date=t.start_date,
        end_date=t.end_date,
        duration_days=t.duration_days,
        travel_vibe=t.travel_vibe,
        budget_tier=t.budget_tier,
        estimated_budget_per_person=t.estimated_budget_per_person,
        status=t.status,
        missing_return_leg=t.missing_return_leg,
        missing_stay=t.missing_stay,
        invite_code=t.invite_code,
        checklist_items=checklist,
        draft_suggestions=resolved_drafts,
        bookings=bookings,
        members=[TripMemberResponse.model_validate(m) for m in t.members],
        schedule_items=[ScheduleItemResponse.model_validate(s) for s in t.schedule_items],
    )


@router.get("", response_model=TripsListResponse)
async def list_trips(
    status: TripStatus | None = Query(default=None),
    include_cancelled: bool = Query(default=False),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TripsListResponse:
    """Return clustered & planned trips with nested bookings, members, and schedule items."""
    stmt = (
        select(Trip)
        .where(Trip.user_id == user.id)
        .options(
            selectinload(Trip.bookings),
            selectinload(Trip.members),
            selectinload(Trip.schedule_items),
        )
        .order_by(Trip.start_date.asc().nulls_last(), Trip.created_at.desc())
    )
    if status is not None:
        stmt = stmt.where(Trip.status == status)

    trips = (await db.execute(stmt)).scalars().all()
    return TripsListResponse(
        user=UserSummary.model_validate(user),
        trips=[_serialize_trip(t, include_cancelled) for t in trips],
    )


@router.post("/plan", response_model=TripResponse)
async def plan_new_trip(
    payload: TripPlanRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
    trip_plus_uid: str | None = Cookie(default=None),
    x_user_id: str | None = Header(default=None),
) -> TripResponse:
    """Generate a dated or undated Day 1..Day X itinerary via Groq openai/gpt-oss-120b."""
    if payload.duration_days < 1 or payload.duration_days > 14:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="duration_days must be between 1 and 14.",
        )

    start_d: date | None = None
    if payload.start_date and payload.start_date.strip():
        try:
            start_d = date.fromisoformat(payload.start_date.strip())
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="start_date must be YYYY-MM-DD.",
            ) from exc

    user_id = _decode_session_cookie(trip_plus_uid) or x_user_id
    user = None
    if user_id:
        user = (await db.execute(select(User).where(User.id == user_id))).scalars().first()
    if user is None:
        user = (await db.execute(select(User).where(User.email == GUEST_EMAIL))).scalars().first()
        if user is None:
            user = User(
                email=GUEST_EMAIL,
                name="Guest Traveller",
                is_demo=True,
                last_synced_at=datetime.now(timezone.utc),
            )
            db.add(user)
            await db.flush()
    set_session_cookie(response, user.id)

    day_dates: list[tuple[int, str | None]] = [
        (d, (start_d + timedelta(days=d - 1)).isoformat() if start_d else None)
        for d in range(1, payload.duration_days + 1)
    ]

    try:
        planned = await generate_date_aware_trip_plan(payload, day_dates)
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Trip+ planning failed: {exc}",
        ) from exc

    start_dt = (
        datetime.combine(start_d, datetime.min.time(), tzinfo=timezone.utc)
        if start_d
        else None
    )
    end_d = start_d + timedelta(days=payload.duration_days - 1) if start_d else None
    end_dt = (
        datetime.combine(end_d, datetime.max.time().replace(microsecond=0), tzinfo=timezone.utc)
        if end_d
        else None
    )
    t_status = _compute_status(start_dt, end_dt)

    trip = Trip(
        user_id=user.id,
        title=planned.trip_title or f"{payload.destination} Trip",
        origin_city=payload.origin_city.strip(),
        destination_city=payload.destination.strip(),
        is_international=payload.is_international,
        start_date=start_dt,
        end_date=end_dt,
        duration_days=payload.duration_days,
        travel_vibe=payload.travel_vibe,
        budget_tier=payload.budget_tier,
        estimated_budget_per_person=planned.estimated_budget_per_person,
        status=t_status,
        missing_return_leg=False,
        missing_stay=False,
        checklist_json=json.dumps(_default_checklist(payload.is_international)),
    )
    db.add(trip)
    await db.flush()
    target_trip_id = trip.id

    owner_name = (user.name or "You").split(" (")[0]
    db.add(
        TripMember(
            trip_id=trip.id,
            name=owner_name,
            email=user.email,
            avatar_color="#0284C7",
            role=MemberRole.OWNER,
        )
    )

    seeded_demo_near = False
    ist_tz = timezone(timedelta(hours=5, minutes=30))
    dest_short = (trip.destination_city or "Destination").split(",")[0].strip()
    orig_short = (trip.origin_city or "Origin").split(",")[0].strip()

    if user.is_demo and start_d is not None:
        days_until = (start_d - datetime.now(ist_tz).date()).days
        if 0 <= days_until <= 30:
            seeded_demo_near = True
            code_prefix = trip.invite_code.replace("-", "")[:4].upper()
            dep_dt = datetime.combine(start_d, datetime.min.time(), tzinfo=ist_tz).replace(hour=9, minute=30)
            arr_dt = dep_dt + timedelta(hours=3, minutes=15)
            checkin_dt = datetime.combine(start_d, datetime.min.time(), tzinfo=ist_tz).replace(hour=14, minute=0)
            checkout_dt = datetime.combine(end_d or start_d, datetime.min.time(), tzinfo=ist_tz).replace(hour=11, minute=0)

            db.add(
                Booking(
                    user_id=user.id,
                    trip_id=trip.id,
                    mode=BookingMode.FLIGHT,
                    status=BookingStatus.CONFIRMED,
                    operator="IndiGo Airlines",
                    pnr=f"6E{code_prefix}",
                    booking_ref=f"6E-{code_prefix}-101",
                    origin=orig_short,
                    destination=dest_short,
                    boarding_point=f"{orig_short} Terminal 3",
                    departure_at=dep_dt,
                    arrival_at=arr_dt,
                    seat_or_room="14A (Window)",
                    gate_or_platform="Gate 18",
                    amount=6450.0,
                    currency="INR",
                    qr_payload=f"TRIP+|FLIGHT|6E{code_prefix}|IndiGo|{dep_dt.isoformat()}",
                    source_email_id=f"demo-near-flt-{trip.id[:8]}",
                )
            )
            db.add(
                Booking(
                    user_id=user.id,
                    trip_id=trip.id,
                    mode=BookingMode.HOTEL,
                    status=BookingStatus.CONFIRMED,
                    operator=f"{dest_short} Boutique Stay",
                    pnr=f"STY{code_prefix}",
                    booking_ref=f"STY-{code_prefix}-202",
                    origin=None,
                    destination=dest_short,
                    boarding_point=f"Central {dest_short}",
                    departure_at=checkin_dt,
                    arrival_at=checkout_dt,
                    seat_or_room="Deluxe Room",
                    gate_or_platform="Front Desk Check-in",
                    amount=8200.0,
                    currency="INR",
                    qr_payload=f"TRIP+|HOTEL|STY{code_prefix}|{dest_short} Stay|{checkin_dt.isoformat()}",
                    source_email_id=f"demo-near-htl-{trip.id[:8]}",
                )
            )
            db.add(
                Booking(
                    user_id=user.id,
                    trip_id=trip.id,
                    mode=BookingMode.INSURANCE,
                    status=BookingStatus.CONFIRMED,
                    operator="TATA AIG Travel Guard",
                    pnr=f"INS{code_prefix}",
                    booking_ref=f"TAG-{code_prefix}-99",
                    origin=orig_short,
                    destination=dest_short,
                    boarding_point="Digital Policy PDF",
                    departure_at=dep_dt,
                    arrival_at=checkout_dt,
                    seat_or_room="Comprehensive Medical & Baggage",
                    emergency_helpline="+91-22-6749-0000",
                    amount=1299.0,
                    currency="INR",
                    qr_payload=f"TRIP+|INSURANCE|INS{code_prefix}|TATA AIG|{dep_dt.isoformat()}",
                    source_email_id=f"demo-near-ins-{trip.id[:8]}",
                )
            )
            if trip.is_international:
                db.add(
                    Booking(
                        user_id=user.id,
                        trip_id=trip.id,
                        mode=BookingMode.VISA,
                        status=BookingStatus.CONFIRMED,
                        operator=f"{dest_short} Official e-Visa",
                        pnr=f"EVS{code_prefix}",
                        booking_ref=f"VISA-{code_prefix}-01",
                        origin=orig_short,
                        destination=dest_short,
                        boarding_point="Immigration e-Gate Pass",
                        departure_at=dep_dt,
                        arrival_at=checkout_dt,
                        seat_or_room="30-Day Tourist e-Visa",
                        emergency_helpline="24x7 Consular Desk",
                        amount=2500.0,
                        currency="INR",
                        qr_payload=f"TRIP+|VISA|EVS{code_prefix}|{dest_short} e-Visa|{dep_dt.isoformat()}",
                        source_email_id=f"demo-near-visa-{trip.id[:8]}",
                    )
                )

    if not seeded_demo_near:
        base_day = start_d or (datetime.now(ist_tz).date() + timedelta(days=1))
        dep_dt = datetime.combine(base_day, datetime.min.time(), tzinfo=ist_tz).replace(hour=9, minute=0)
        day1_transit = next(
            (s for s in planned.items if s.day_number == 1 and s.type in ("FLIGHT", "TRANSIT")),
            None,
        )
        transit_mode = BookingMode.FLIGHT
        if day1_transit and day1_transit.type == "TRANSIT":
            lower_title = day1_transit.title.lower()
            if "bus" in lower_title:
                transit_mode = BookingMode.BUS
            elif "train" in lower_title or "rail" in lower_title:
                transit_mode = BookingMode.TRAIN

        db.add(
            Booking(
                user_id=user.id,
                trip_id=trip.id,
                mode=transit_mode,
                status=BookingStatus.PENDING_BOOKING,
                operator="Awaiting Ticket (Sync Gmail or Upload)",
                origin=orig_short,
                destination=dest_short,
                boarding_point=day1_transit.location_address if day1_transit else f"{orig_short} Departure",
                departure_at=dep_dt,
                seat_or_room="Unassigned — Upload ticket or Sync Gmail",
                qr_payload=f"TRIP+|PENDING|{transit_mode.value}|{trip.id[:8]}",
                source_email_id=f"planned-out-{trip.id[:8]}",
            )
        )
        if trip.is_international:
            db.add(
                Booking(
                    user_id=user.id,
                    trip_id=trip.id,
                    mode=BookingMode.VISA,
                    status=BookingStatus.ACTION_REQUIRED,
                    operator=f"{dest_short} e-Visa",
                    origin=orig_short,
                    destination=dest_short,
                    boarding_point="Visa Document Required",
                    departure_at=dep_dt,
                    seat_or_room=f"Required for {dest_short} entry — Upload e-Visa PDF or Sync Gmail",
                    qr_payload=f"TRIP+|VISA-ACTION|{trip.id[:8]}",
                    source_email_id=f"planned-visa-{trip.id[:8]}",
                )
            )
        await db.flush()

        # Auto-scan existing user bookings (e.g., from Gmail sync) for a date + destination match
        if start_d is not None:
            win_start = datetime.combine(start_d - timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc)
            win_end = datetime.combine((end_d or start_d) + timedelta(days=1), datetime.max.time(), tzinfo=timezone.utc)
            existing_b_stmt = select(Booking).where(
                Booking.user_id == user.id,
                Booking.trip_id.is_(None),
                Booking.status == BookingStatus.CONFIRMED,
                Booking.departure_at >= win_start,
                Booking.departure_at <= win_end,
            )
            dest_lower = dest_short.lower()
            for existing_b in (await db.execute(existing_b_stmt)).scalars().all():
                b_dest = (existing_b.destination or "").lower()
                if dest_lower in b_dest or b_dest in dest_lower:
                    await _attach_booking_to_planned_trip(db, existing_b, trip)

    drafts_to_return: list[PlannedDaySlot] = []
    if payload.commit_immediately:
        for slot in planned.items:
            cal_date: str | None = None
            if start_d:
                cal_date = slot.calendar_date
                if not cal_date and 1 <= slot.day_number <= len(day_dates):
                    cal_date = day_dates[slot.day_number - 1][1]
            time_part = SLOT_TIME_MAP.get(slot.time_slot, "09:00:00")
            iso_key = (
                f"{cal_date}T{time_part}+05:30"
                if cal_date
                else f"2099-01-{slot.day_number:02d}T{time_part}+05:30"
            )
            db.add(
                ScheduleItem(
                    trip_id=trip.id,
                    day_number=slot.day_number,
                    calendar_date=cal_date,
                    time_slot=slot.time_slot,
                    exact_time=slot.exact_time,
                    type=ScheduleItemType(slot.type),
                    title=slot.title,
                    city_or_area=slot.city_or_area,
                    location=slot.location_address or slot.city_or_area,
                    start_time_iso=iso_key,
                    notes=slot.notes,
                    source="GROQ_PLANNER",
                    added_by="Trip+ Planner",
                )
            )
    else:
        for slot in planned.items:
            if start_d and not slot.calendar_date and 1 <= slot.day_number <= len(day_dates):
                slot.calendar_date = day_dates[slot.day_number - 1][1]
            drafts_to_return.append(slot)
        trip.draft_suggestions_json = json.dumps(
            [s.model_dump() for s in drafts_to_return]
        )

    route_note = f" ({planned.route_summary})" if planned.route_summary else ""
    date_note = (
        f"from **{start_d.strftime('%d %b')}** to **{end_d.strftime('%d %b %Y')}**"
        if start_d and end_d
        else "(undated draft — click **Add Travel Dates** when ready)"
    )
    db.add(
        ChatMessage(
            trip_id=trip.id,
            sender_name="Trip+ AI",
            sender_type=ChatSenderType.AI_AGENT,
            content=(
                f"Planned your {payload.duration_days}-day **{trip.title}**{route_note} {date_note} "
                f"in **{payload.budget_tier.title()}** tier."
            ),
        )
    )

    await db.commit()

    refreshed = (
        await db.execute(
            select(Trip)
            .where(Trip.id == target_trip_id)
            .options(
                selectinload(Trip.bookings),
                selectinload(Trip.members),
                selectinload(Trip.schedule_items),
            )
            .execution_options(populate_existing=True)
        )
    ).scalars().first()
    return _serialize_trip(refreshed or trip, draft_suggestions=drafts_to_return)


@router.post("/{trip_id}/schedule/batch", response_model=TripResponse)
async def batch_add_schedule_items(
    trip_id: str,
    payload: BatchScheduleRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TripResponse:
    """Bulk-insert selected stops into schedule_items and post a SYSTEM_EVENT pill."""
    trip = (
        await db.execute(
            select(Trip).where(Trip.id == trip_id, Trip.user_id == user.id)
        )
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")
    target_trip_id = trip.id

    first_created_id: str | None = None
    for slot in payload.items:
        day_num = max(1, slot.day_number or 1)
        cal_date = slot.calendar_date
        if not cal_date and trip.start_date:
            cal_date = (trip.start_date.date() + timedelta(days=day_num - 1)).isoformat()
        time_part = SLOT_TIME_MAP.get(slot.time_slot, "09:00:00")
        iso_key = (
            f"{cal_date}T{time_part}+05:30"
            if cal_date
            else f"2099-01-{day_num:02d}T{time_part}+05:30"
        )
        sched = ScheduleItem(
            trip_id=trip.id,
            day_number=day_num,
            calendar_date=cal_date,
            time_slot=slot.time_slot,
            exact_time=slot.exact_time,
            type=ScheduleItemType(slot.type),
            title=slot.title,
            city_or_area=slot.city_or_area,
            location=slot.location_address or slot.city_or_area,
            start_time_iso=iso_key,
            notes=slot.notes,
            source="GROQ_PLANNER",
            added_by=(user.name or "You").split(" (")[0],
        )
        db.add(sched)
        await db.flush()
        if first_created_id is None:
            first_created_id = sched.id

    if payload.items:
        added_keys = {
            (max(1, s.day_number or 1), s.title.strip().lower())
            for s in payload.items
        }
        try:
            existing_drafts = json.loads(trip.draft_suggestions_json or "[]")
            remaining_drafts = [
                d
                for d in existing_drafts
                if (
                    max(1, int(d.get("day_number") or 1)),
                    str(d.get("title") or "").strip().lower(),
                )
                not in added_keys
            ]
            trip.draft_suggestions_json = json.dumps(remaining_drafts)
        except Exception:
            pass

        summary = (
            f"Trip+ added {payload.items[0].title} to Day {payload.items[0].day_number}"
            if len(payload.items) == 1
            else f"Trip+ added {len(payload.items)} stops to your trip plan"
        )
        db.add(
            ChatMessage(
                trip_id=trip.id,
                sender_name="Trip+ AI",
                sender_type=ChatSenderType.SYSTEM_EVENT,
                content=summary,
                structured_card_json=json.dumps({
                    "type": "SCHEDULE_UPDATED",
                    "schedule_item": {"id": first_created_id} if first_created_id else None,
                    "added_count": len(payload.items),
                }),
            )
        )

    await db.commit()
    refreshed = (
        await db.execute(
            select(Trip)
            .where(Trip.id == target_trip_id)
            .options(
                selectinload(Trip.bookings),
                selectinload(Trip.members),
                selectinload(Trip.schedule_items),
            )
            .execution_options(populate_existing=True)
        )
    ).scalars().first()
    return _serialize_trip(refreshed or trip)


@router.patch("/{trip_id}/checklist", response_model=TripResponse)
async def update_trip_checklist(
    trip_id: str,
    payload: UpdateChecklistRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TripResponse:
    """Update interactive packing & pre-trip checklist items."""
    trip = (
        await db.execute(
            select(Trip)
            .where(Trip.id == trip_id, Trip.user_id == user.id)
            .options(
                selectinload(Trip.bookings),
                selectinload(Trip.members),
                selectinload(Trip.schedule_items),
            )
        )
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")
    target_trip_id = trip.id

    trip.checklist_json = json.dumps(payload.items)
    await db.commit()
    await db.refresh(trip)
    return _serialize_trip(trip)


@router.post("/{trip_id}/suggestions/refresh", response_model=TripResponse)
async def refresh_trip_suggestions(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TripResponse:
    """Generate fresh Trip+ Day 1..N draft suggestions for an existing trip."""
    trip = (
        await db.execute(
            select(Trip)
            .where(Trip.id == trip_id, Trip.user_id == user.id)
            .options(
                selectinload(Trip.bookings),
                selectinload(Trip.members),
                selectinload(Trip.schedule_items),
            )
        )
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")
    target_trip_id = trip.id

    start_d = trip.start_date.date() if trip.start_date else None
    duration = max(1, min(14, trip.duration_days or 1))
    day_dates: list[tuple[int, str | None]] = [
        (d, (start_d + timedelta(days=d - 1)).isoformat() if start_d else None)
        for d in range(1, duration + 1)
    ]
    req = TripPlanRequest(
        origin_city=trip.origin_city or "New Delhi, India",
        destination=trip.destination_city,
        start_date=start_d.isoformat() if start_d else None,
        duration_days=duration,
        budget_tier=(trip.budget_tier or "BALANCED"),  # type: ignore[arg-type]
        travel_vibe=trip.travel_vibe,
        is_international=trip.is_international,
        commit_immediately=False,
    )
    try:
        planned = await generate_date_aware_trip_plan(req, day_dates)
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Trip+ planning failed: {exc}",
        ) from exc

    drafts: list[PlannedDaySlot] = []
    for slot in planned.items:
        if start_d and not slot.calendar_date and 1 <= slot.day_number <= len(day_dates):
            slot.calendar_date = day_dates[slot.day_number - 1][1]
        drafts.append(slot)

    trip.draft_suggestions_json = json.dumps([s.model_dump() for s in drafts])
    await db.commit()
    refreshed = (
        await db.execute(
            select(Trip)
            .where(Trip.id == target_trip_id)
            .options(
                selectinload(Trip.bookings),
                selectinload(Trip.members),
                selectinload(Trip.schedule_items),
            )
            .execution_options(populate_existing=True)
        )
    ).scalars().first()
    return _serialize_trip(refreshed or trip, draft_suggestions=drafts)


@router.delete("/{trip_id}")
async def delete_trip(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Delete a trip plan and its associated schedule items, chat, and expenses."""
    trip = (
        await db.execute(select(Trip).where(Trip.id == trip_id, Trip.user_id == user.id))
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")
    target_trip_id = trip.id

    await db.delete(trip)
    await db.commit()
    return {"status": "deleted", "trip_id": trip_id}


@router.patch("/{trip_id}/dates", response_model=TripResponse)
async def update_trip_dates(
    trip_id: str,
    payload: UpdateTripDatesRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TripResponse:
    """Assign or shift Start Date, recalculate Day 1..X calendar dates, and auto-sync Gmail."""
    trip = (
        await db.execute(
            select(Trip)
            .where(Trip.id == trip_id, Trip.user_id == user.id)
            .options(selectinload(Trip.schedule_items))
        )
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")
    target_trip_id = trip.id

    try:
        start_d = date.fromisoformat(payload.start_date.strip())
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="start_date must be YYYY-MM-DD.",
        ) from exc

    if payload.duration_days is not None and 1 <= payload.duration_days <= 14:
        trip.duration_days = payload.duration_days

    end_d = start_d + timedelta(days=trip.duration_days - 1)
    trip.start_date = datetime.combine(start_d, datetime.min.time(), tzinfo=timezone.utc)
    trip.end_date = datetime.combine(
        end_d, datetime.max.time().replace(microsecond=0), tzinfo=timezone.utc
    )
    trip.status = _compute_status(trip.start_date, trip.end_date)

    for item in trip.schedule_items:
        day_num = max(1, item.day_number or 1)
        new_cal = (start_d + timedelta(days=day_num - 1)).isoformat()
        item.calendar_date = new_cal
        time_part = SLOT_TIME_MAP.get(item.time_slot or "MORNING", "09:00:00")
        item.start_time_iso = f"{new_cal}T{time_part}+05:30"

    await db.flush()

    if payload.auto_sync_gmail and not user.is_demo and user.access_token:
        existing_ids = {
            row
            for row in (
                await db.execute(
                    select(Booking.source_email_id).where(
                        Booking.user_id == user.id,
                        Booking.source_email_id.is_not(None),
                    )
                )
            )
            .scalars()
            .all()
            if row
        }
        messages = fetch_candidate_travel_emails(user, existing_ids)
        for msg in messages:
            extracted = await extract_booking_from_text(msg.envelope_text)
            if not extracted.is_travel_booking or not extracted.mode or not extracted.departure_at:
                continue
            if extracted.is_cancellation or extracted.status == BookingStatus.CANCELLED:
                await match_and_cancel_booking(db, user.id, extracted)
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
            db.add(
                Booking(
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
            )
        await db.flush()
        user.last_synced_at = datetime.now(timezone.utc)
        await recluster_user_trips(db, user.id)
    else:
        await db.commit()

    refreshed = (
        await db.execute(
            select(Trip)
            .where(Trip.id == target_trip_id)
            .options(
                selectinload(Trip.bookings),
                selectinload(Trip.members),
                selectinload(Trip.schedule_items),
            )
            .execution_options(populate_existing=True)
        )
    ).scalars().first()
    return _serialize_trip(refreshed or trip)


@router.post("/{trip_id}/schedule/batch", response_model=TripResponse)
async def batch_add_schedule_items(
    trip_id: str,
    payload: BatchScheduleRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TripResponse:
    """Bulk-insert selected stops into schedule_items and post a SYSTEM_EVENT pill."""
    trip = (
        await db.execute(
            select(Trip).where(Trip.id == trip_id, Trip.user_id == user.id)
        )
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")
    target_trip_id = trip.id

    first_created_id: str | None = None
    for slot in payload.items:
        day_num = max(1, slot.day_number or 1)
        cal_date = slot.calendar_date
        if not cal_date and trip.start_date:
            cal_date = (trip.start_date.date() + timedelta(days=day_num - 1)).isoformat()
        time_part = SLOT_TIME_MAP.get(slot.time_slot, "09:00:00")
        iso_key = (
            f"{cal_date}T{time_part}+05:30"
            if cal_date
            else f"2099-01-{day_num:02d}T{time_part}+05:30"
        )
        sched = ScheduleItem(
            trip_id=trip.id,
            day_number=day_num,
            calendar_date=cal_date,
            time_slot=slot.time_slot,
            exact_time=slot.exact_time,
            type=ScheduleItemType(slot.type),
            title=slot.title,
            city_or_area=slot.city_or_area,
            location=slot.location_address or slot.city_or_area,
            start_time_iso=iso_key,
            notes=slot.notes,
            source="GROQ_PLANNER",
            added_by=(user.name or "You").split(" (")[0],
        )
        db.add(sched)
        await db.flush()
        if first_created_id is None:
            first_created_id = sched.id

    if payload.items:
        added_keys = {
            (max(1, s.day_number or 1), s.title.strip().lower())
            for s in payload.items
        }
        try:
            existing_drafts = json.loads(trip.draft_suggestions_json or "[]")
            remaining_drafts = [
                d
                for d in existing_drafts
                if (
                    max(1, int(d.get("day_number") or 1)),
                    str(d.get("title") or "").strip().lower(),
                )
                not in added_keys
            ]
            trip.draft_suggestions_json = json.dumps(remaining_drafts)
        except Exception:
            pass

        summary = (
            f"Trip+ added {payload.items[0].title} to Day {payload.items[0].day_number}"
            if len(payload.items) == 1
            else f"Trip+ added {len(payload.items)} stops to your trip plan"
        )
        db.add(
            ChatMessage(
                trip_id=trip.id,
                sender_name="Trip+ AI",
                sender_type=ChatSenderType.SYSTEM_EVENT,
                content=summary,
                structured_card_json=json.dumps({
                    "type": "SCHEDULE_UPDATED",
                    "schedule_item": {"id": first_created_id} if first_created_id else None,
                    "added_count": len(payload.items),
                }),
            )
        )

    await db.commit()
    refreshed = (
        await db.execute(
            select(Trip)
            .where(Trip.id == target_trip_id)
            .options(
                selectinload(Trip.bookings),
                selectinload(Trip.members),
                selectinload(Trip.schedule_items),
            )
            .execution_options(populate_existing=True)
        )
    ).scalars().first()
    return _serialize_trip(refreshed or trip)


@router.patch("/{trip_id}/checklist", response_model=TripResponse)
async def update_trip_checklist(
    trip_id: str,
    payload: UpdateChecklistRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TripResponse:
    """Update interactive packing & pre-trip checklist items."""
    trip = (
        await db.execute(
            select(Trip)
            .where(Trip.id == trip_id, Trip.user_id == user.id)
            .options(
                selectinload(Trip.bookings),
                selectinload(Trip.members),
                selectinload(Trip.schedule_items),
            )
        )
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")
    target_trip_id = trip.id

    trip.checklist_json = json.dumps(payload.items)
    await db.commit()
    await db.refresh(trip)
    return _serialize_trip(trip)


@router.post("/{trip_id}/suggestions/refresh", response_model=TripResponse)
async def refresh_trip_suggestions(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TripResponse:
    """Generate fresh Trip+ Day 1..N draft suggestions for an existing trip."""
    trip = (
        await db.execute(
            select(Trip)
            .where(Trip.id == trip_id, Trip.user_id == user.id)
            .options(
                selectinload(Trip.bookings),
                selectinload(Trip.members),
                selectinload(Trip.schedule_items),
            )
        )
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")
    target_trip_id = trip.id

    start_d = trip.start_date.date() if trip.start_date else None
    duration = max(1, min(14, trip.duration_days or 1))
    day_dates: list[tuple[int, str | None]] = [
        (d, (start_d + timedelta(days=d - 1)).isoformat() if start_d else None)
        for d in range(1, duration + 1)
    ]
    req = TripPlanRequest(
        origin_city=trip.origin_city or "New Delhi, India",
        destination=trip.destination_city,
        start_date=start_d.isoformat() if start_d else None,
        duration_days=duration,
        budget_tier=(trip.budget_tier or "BALANCED"),  # type: ignore[arg-type]
        travel_vibe=trip.travel_vibe,
        is_international=trip.is_international,
        commit_immediately=False,
    )
    try:
        planned = await generate_date_aware_trip_plan(req, day_dates)
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Trip+ planning failed: {exc}",
        ) from exc

    drafts: list[PlannedDaySlot] = []
    for slot in planned.items:
        if start_d and not slot.calendar_date and 1 <= slot.day_number <= len(day_dates):
            slot.calendar_date = day_dates[slot.day_number - 1][1]
        drafts.append(slot)

    trip.draft_suggestions_json = json.dumps([s.model_dump() for s in drafts])
    await db.commit()
    refreshed = (
        await db.execute(
            select(Trip)
            .where(Trip.id == target_trip_id)
            .options(
                selectinload(Trip.bookings),
                selectinload(Trip.members),
                selectinload(Trip.schedule_items),
            )
            .execution_options(populate_existing=True)
        )
    ).scalars().first()
    return _serialize_trip(refreshed or trip, draft_suggestions=drafts)


@router.delete("/{trip_id}")
async def delete_trip(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Delete a trip plan and its associated schedule items, chat, and expenses."""
    trip = (
        await db.execute(select(Trip).where(Trip.id == trip_id, Trip.user_id == user.id))
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")
    target_trip_id = trip.id

    await db.delete(trip)
    await db.commit()
    return {"status": "deleted", "trip_id": trip_id}

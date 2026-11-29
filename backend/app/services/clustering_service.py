"""Cancellation matching, date/destination trip clustering, and missing-leg detection."""

import json
from collections import Counter
from datetime import datetime, timedelta, timezone
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.booking import Booking, BookingMode, BookingStatus
from app.models.expense import Expense
from app.models.schedule_item import ScheduleItem, ScheduleItemType
from app.models.trip import Trip, TripStatus
from app.models.trip_member import MemberRole, TripMember
from app.models.user import User
from app.schemas.llm import ExtractedBooking


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _norm_city(city: str | None) -> str:
    return (city or "").strip().lower()


async def match_and_cancel_booking(
    db: AsyncSession, user_id: str, extracted: ExtractedBooking
) -> Booking | None:
    """Match a cancellation email against an existing booking by PNR or composite key."""
    if extracted.pnr:
        stmt = select(Booking).where(
            Booking.user_id == user_id,
            Booking.pnr.ilike(extracted.pnr.strip()),
            Booking.status != BookingStatus.CANCELLED,
        )
        match = (await db.execute(stmt)).scalars().first()
        if match:
            match.status = BookingStatus.CANCELLED
            return match

    if extracted.mode and extracted.operator and extracted.departure_at:
        try:
            target_dt = datetime.fromisoformat(extracted.departure_at)
        except ValueError:
            target_dt = None

        if target_dt:
            stmt = select(Booking).where(
                Booking.user_id == user_id,
                Booking.mode == extracted.mode,
                Booking.operator.ilike(f"%{extracted.operator.strip()}%"),
                Booking.status != BookingStatus.CANCELLED,
            )
            candidates = (await db.execute(stmt)).scalars().all()
            for candidate in candidates:
                if candidate.departure_at.date() == target_dt.date():
                    candidate.status = BookingStatus.CANCELLED
                    return candidate

    return None


def _compute_trip_status(start_date: datetime, end_date: datetime) -> TripStatus:
    now = datetime.now(timezone.utc)
    start_utc = _ensure_utc(start_date)
    end_utc = _ensure_utc(end_date)
    if now < start_utc:
        return TripStatus.UPCOMING
    if start_utc <= now <= end_utc:
        return TripStatus.ACTIVE
    return TripStatus.PAST


def _derive_destination_city(cluster: list[Booking]) -> str:
    hotel_cities = [b.destination for b in cluster if b.mode == BookingMode.HOTEL and b.destination]
    if hotel_cities:
        return Counter(hotel_cities).most_common(1)[0][0]
    transit_dests = [b.destination for b in cluster if b.destination]
    if transit_dests:
        return transit_dests[0]
    return "Destination"


def _detect_missing_legs(
    cluster: list[Booking], start_date: datetime, end_date: datetime
) -> tuple[bool, bool]:
    """Return (missing_return_leg, missing_stay)."""
    duration = _ensure_utc(end_date) - _ensure_utc(start_date)
    has_hotel = any(b.mode == BookingMode.HOTEL for b in cluster)
    missing_stay = duration > timedelta(hours=18) and not has_hotel

    transit_legs = [b for b in cluster if b.mode != BookingMode.HOTEL]
    missing_return_leg = False
    if transit_legs:
        first_origin = _norm_city(transit_legs[0].origin)
        if first_origin:
            has_return = any(
                _norm_city(leg.destination) == first_origin
                for leg in transit_legs[1:]
            )
            missing_return_leg = not has_return

    return missing_return_leg, missing_stay


async def _attach_booking_to_planned_trip(
    db: AsyncSession, booking: Booking, planned_trip: Trip
) -> None:
    """Link an incoming booking to a planned trip, replace placeholders, and upgrade matching schedule slots."""
    booking.trip_id = planned_trip.id
    b_date = booking.departure_at.date().isoformat()

    # Remove any Awaiting Ticket / Action Required placeholder of the same mode
    placeholder_stmt = select(Booking).where(
        Booking.trip_id == planned_trip.id,
        Booking.mode == booking.mode,
        Booking.status.in_([BookingStatus.PENDING_BOOKING, BookingStatus.ACTION_REQUIRED]),
        Booking.id != booking.id,
    )
    for ph in (await db.execute(placeholder_stmt)).scalars().all():
        await db.delete(ph)

    sched_stmt = select(ScheduleItem).where(
        ScheduleItem.trip_id == planned_trip.id,
        ScheduleItem.linked_booking_id.is_(None),
    )
    slots = list((await db.execute(sched_stmt)).scalars().all())

    target_types = {
        BookingMode.FLIGHT: {ScheduleItemType.FLIGHT, ScheduleItemType.TRANSIT},
        BookingMode.BUS: {ScheduleItemType.TRANSIT},
        BookingMode.TRAIN: {ScheduleItemType.TRANSIT},
        BookingMode.HOTEL: {ScheduleItemType.STAY},
        BookingMode.EVENT_ACTIVITY: {ScheduleItemType.ACTIVITY, ScheduleItemType.TREK},
    }.get(booking.mode, set())

    matched_slot = next(
        (
            s
            for s in slots
            if s.calendar_date == b_date and s.type in target_types
        ),
        None,
    )
    if matched_slot is None:
        matched_slot = next((s for s in slots if s.type in target_types), None)

    if matched_slot:
        matched_slot.linked_booking_id = booking.id
        matched_slot.source = "GMAIL_SYNC"
        matched_slot.title = f"{booking.operator} ({booking.pnr or 'Confirmed'})"
        if booking.boarding_point:
            matched_slot.location = booking.boarding_point

    # Auto-seed expense if amount > 0 and not already seeded for this booking
    if booking.amount and booking.amount > 0:
        existing_exp = (
            await db.execute(select(Expense).where(Expense.booking_id == booking.id))
        ).scalars().first()
        if not existing_exp:
            members = (
                await db.execute(
                    select(TripMember).where(TripMember.trip_id == planned_trip.id)
                )
            ).scalars().all()
            if members:
                per_person = round(float(booking.amount) / len(members), 2)
                split_json = json.dumps([
                    {
                        "member_id": m.id,
                        "member_name": m.name,
                        "share_amount": per_person,
                    }
                    for m in members
                ])
                cat = "STAY" if booking.mode == BookingMode.HOTEL else "TRANSIT"
                db.add(
                    Expense(
                        trip_id=planned_trip.id,
                        booking_id=booking.id,
                        merchant_or_title=booking.operator,
                        category=cat,
                        total_amount=float(booking.amount),
                        currency=booking.currency,
                        paid_by_member_id=members[0].id,
                        split_between_json=split_json,
                        line_items_json="[]",
                    )
                )


async def recluster_user_trips(db: AsyncSession, user_id: str) -> int:
    """Re-cluster bookings while preserving AI-planned trips and upgrading matched slots."""
    stmt = (
        select(Booking)
        .where(Booking.user_id == user_id)
        .order_by(Booking.departure_at.asc())
    )
    all_bookings = list((await db.execute(stmt)).scalars().all())

    # Identify existing planned trips (have GROQ_PLANNER or CHAT_AGENT schedule items)
    existing_trips = (
        await db.execute(select(Trip).where(Trip.user_id == user_id))
    ).scalars().all()
    planned_trips: list[Trip] = []
    disposable_trip_ids: list[str] = []

    for t in existing_trips:
        has_planner_items = (
            await db.execute(
                select(ScheduleItem.id).where(
                    ScheduleItem.trip_id == t.id,
                    ScheduleItem.source.in_(["GROQ_PLANNER", "CHAT_AGENT", "GMAIL_SYNC"]),
                )
            )
        ).first()
        if has_planner_items:
            planned_trips.append(t)
        else:
            disposable_trip_ids.append(t.id)

    for b in all_bookings:
        if b.trip_id in disposable_trip_ids:
            b.trip_id = None
    await db.flush()
    if disposable_trip_ids:
        await db.execute(delete(Trip).where(Trip.id.in_(disposable_trip_ids)))
        await db.flush()

    active_bookings = [b for b in all_bookings if b.status != BookingStatus.CANCELLED]
    unassigned_bookings: list[Booking] = []

    # First, try matching active bookings to any existing planned trip by date/destination
    for b in active_bookings:
        if b.trip_id and any(pt.id == b.trip_id for pt in planned_trips):
            continue
        b_dep = _ensure_utc(b.departure_at)
        b_dest = _norm_city(b.destination)
        b_orig = _norm_city(b.origin)
        matched_pt = None
        for pt in planned_trips:
            if pt.start_date is None or pt.end_date is None:
                continue
            pt_start = _ensure_utc(pt.start_date) - timedelta(days=1)
            pt_end = _ensure_utc(pt.end_date) + timedelta(days=1)
            pt_dest = _norm_city(pt.destination_city)
            city_match = (
                pt_dest in b_dest
                or b_dest in pt_dest
                or (b_orig and pt_dest in b_orig)
            )
            if pt_start <= b_dep <= pt_end and (city_match or pt.is_international):
                matched_pt = pt
                break
        if matched_pt:
            await _attach_booking_to_planned_trip(db, b, matched_pt)
        else:
            unassigned_bookings.append(b)

    if not unassigned_bookings:
        await db.commit()
        return len(planned_trips)

    active_bookings = unassigned_bookings

    clusters: list[list[Booking]] = []
    current_cluster: list[Booking] = [active_bookings[0]]
    current_end = _ensure_utc(active_bookings[0].arrival_at or active_bookings[0].departure_at)
    current_dest = _norm_city(active_bookings[0].destination)

    for booking in active_bookings[1:]:
        dep = _ensure_utc(booking.departure_at)
        arr = _ensure_utc(booking.arrival_at or booking.departure_at)
        gap = dep - current_end

        same_city = (
            _norm_city(booking.destination) == current_dest
            or _norm_city(booking.origin) == current_dest
        )

        if gap <= timedelta(hours=48) or (same_city and gap <= timedelta(days=7)):
            current_cluster.append(booking)
            if arr > current_end:
                current_end = arr
        else:
            clusters.append(current_cluster)
            current_cluster = [booking]
            current_end = arr
            current_dest = _norm_city(booking.destination)

    clusters.append(current_cluster)

    for cluster in clusters:
        start_date = min(b.departure_at for b in cluster)
        end_date = max(b.arrival_at or b.departure_at for b in cluster)
        dest_city = _derive_destination_city(cluster)
        missing_return, missing_stay = _detect_missing_legs(cluster, start_date, end_date)
        status = _compute_trip_status(start_date, end_date)

        title = f"{dest_city} Trip"
        if len(cluster) == 1 and cluster[0].origin:
            title = f"{cluster[0].origin} → {dest_city}"

        trip = Trip(
            user_id=user_id,
            title=title,
            destination_city=dest_city,
            start_date=start_date,
            end_date=end_date,
            status=status,
            missing_return_leg=missing_return,
            missing_stay=missing_stay,
        )
        db.add(trip)
        await db.flush()

        for b in cluster:
            b.trip_id = trip.id

        # Seed creator as OWNER in trip_members
        user_obj = (await db.execute(select(User).where(User.id == user_id))).scalars().first()
        owner_name = (user_obj.name or "You").split(" (")[0] if user_obj else "You"
        owner_member = TripMember(
            trip_id=trip.id,
            name=owner_name,
            email=user_obj.email if user_obj else None,
            avatar_color="#0284C7",
            role=MemberRole.OWNER,
        )
        db.add(owner_member)
        await db.flush()

        # Auto-seed confirmed bookings with amount > 0 into expenses
        for b in cluster:
            if b.amount and b.amount > 0:
                cat = "STAY" if b.mode == BookingMode.HOTEL else "TRANSIT"
                split_json = json.dumps([
                    {
                        "member_id": owner_member.id,
                        "member_name": owner_member.name,
                        "share_amount": round(float(b.amount), 2),
                    }
                ])
                db.add(
                    Expense(
                        trip_id=trip.id,
                        booking_id=b.id,
                        merchant_or_title=b.operator,
                        category=cat,
                        total_amount=float(b.amount),
                        currency=b.currency,
                        paid_by_member_id=owner_member.id,
                        split_between_json=split_json,
                        line_items_json="[]",
                    )
                )

    await db.commit()
    return len(planned_trips) + len(clusters)

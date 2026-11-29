"""Deterministic Indian travel dataset seeder for Demo Mode (with v2 group chat & splits)."""

import json
from datetime import datetime, timedelta, timezone
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.booking import Booking, BookingMode, BookingStatus
from app.models.chat_message import ChatMessage, ChatSenderType
from app.models.expense import Expense
from app.models.schedule_item import ScheduleItem, ScheduleItemType
from app.models.trip import Trip
from app.models.trip_member import MemberRole, TripMember
from app.models.user import User
from app.services.clustering_service import recluster_user_trips

DEMO_EMAIL = "demo@tripplus.local"
IST = timezone(timedelta(hours=5, minutes=30))


async def seed_demo_data(db: AsyncSession, reset_existing: bool = True) -> tuple[User, int, int]:
    """Create or reset the demo user with realistic Indian travel itineraries, friends & splits."""
    stmt = select(User).where(User.email == DEMO_EMAIL)
    user = (await db.execute(stmt)).scalars().first()

    if user is None:
        user = User(
            email=DEMO_EMAIL,
            name="Aarav Sharma (Demo)",
            is_demo=True,
            last_synced_at=datetime.now(timezone.utc),
        )
        db.add(user)
        await db.flush()
    else:
        user.is_demo = True
        user.last_synced_at = datetime.now(timezone.utc)
        if reset_existing:
            await db.execute(delete(Booking).where(Booking.user_id == user.id))
            await db.execute(delete(Trip).where(Trip.user_id == user.id))
            await db.flush()

    now_ist = datetime.now(IST).replace(minute=0, second=0, microsecond=0)

    # Trip 1: Delhi -> Dehradun FlixBus + Hotel (Upcoming in 3 days, missing return leg)
    d1_dep = (now_ist + timedelta(days=3)).replace(hour=22, minute=30)
    d1_arr = d1_dep + timedelta(hours=6, minutes=45)
    h1_in = d1_arr.replace(hour=12, minute=0)
    h1_out = h1_in + timedelta(days=2)

    # Trip 2: Delhi -> Goa IndiGo Flight + Beach Resort + Return Flight (Upcoming in 18 days)
    f1_dep = (now_ist + timedelta(days=18)).replace(hour=6, minute=15)
    f1_arr = f1_dep + timedelta(hours=2, minutes=35)
    h2_in = f1_arr.replace(hour=13, minute=0)
    h2_out = h2_in + timedelta(days=4, hours=-2)
    f2_dep = h2_out.replace(hour=15, minute=40)
    f2_arr = f2_dep + timedelta(hours=2, minutes=40)

    # Trip 3: Past Jaipur Shatabdi Express
    t_past_dep = (now_ist - timedelta(days=14)).replace(hour=6, minute=5)
    t_past_arr = t_past_dep + timedelta(hours=4, minutes=35)

    demo_bookings = [
        Booking(
            user_id=user.id,
            mode=BookingMode.BUS,
            status=BookingStatus.CONFIRMED,
            operator="FlixBus India",
            pnr="FLX992841",
            booking_ref="FB-DEL-DDN-882",
            origin="New Delhi",
            destination="Dehradun",
            boarding_point="ISBT Kashmere Gate, Bay 12",
            departure_at=d1_dep,
            arrival_at=d1_arr,
            seat_or_room="14A (Lower Sleeper)",
            gate_or_platform="Bay 12",
            amount=799.0,
            currency="INR",
            qr_payload=f"TRIP+|BUS|FLX992841|FlixBus India|{d1_dep.isoformat()}",
            source_email_id="demo-msg-ddn-bus",
        ),
        Booking(
            user_id=user.id,
            mode=BookingMode.HOTEL,
            status=BookingStatus.CONFIRMED,
            operator="Zostel Dehradun",
            pnr="ZST441209",
            booking_ref="ZST-2026-4412",
            origin=None,
            destination="Dehradun",
            boarding_point="Rajpur Road, Jakhan, Dehradun",
            departure_at=h1_in,
            arrival_at=h1_out,
            seat_or_room="Private Deluxe Room",
            gate_or_platform="Front Desk Check-in",
            amount=3450.0,
            currency="INR",
            qr_payload=f"TRIP+|HOTEL|ZST441209|Zostel Dehradun|{h1_in.isoformat()}",
            source_email_id="demo-msg-ddn-hotel",
        ),
        Booking(
            user_id=user.id,
            mode=BookingMode.FLIGHT,
            status=BookingStatus.CONFIRMED,
            operator="IndiGo 6E-214",
            pnr="PNR8K4M2",
            booking_ref="6E-DEL-GOI-214",
            origin="New Delhi",
            destination="Goa",
            boarding_point="Indira Gandhi Intl Airport (DEL), Terminal 3",
            departure_at=f1_dep,
            arrival_at=f1_arr,
            seat_or_room="12F (Window)",
            gate_or_platform="T3 · Gate 24B",
            amount=5490.0,
            currency="INR",
            qr_payload=f"TRIP+|FLIGHT|PNR8K4M2|IndiGo 6E-214|{f1_dep.isoformat()}",
            source_email_id="demo-msg-goa-flt-out",
        ),
        Booking(
            user_id=user.id,
            mode=BookingMode.HOTEL,
            status=BookingStatus.CONFIRMED,
            operator="Taj Fort Aguada Resort",
            pnr="TAJ773190",
            booking_ref="TAJ-GOA-7731",
            origin=None,
            destination="Goa",
            boarding_point="Sinquerim Beach, Candolim, Goa",
            departure_at=h2_in,
            arrival_at=h2_out,
            seat_or_room="Sea View Cottage #08",
            gate_or_platform="Main Lobby",
            amount=28500.0,
            currency="INR",
            qr_payload=f"TRIP+|HOTEL|TAJ773190|Taj Fort Aguada Resort|{h2_in.isoformat()}",
            source_email_id="demo-msg-goa-hotel",
        ),
        Booking(
            user_id=user.id,
            mode=BookingMode.FLIGHT,
            status=BookingStatus.CONFIRMED,
            operator="IndiGo 6E-609",
            pnr="PNR8K4M9",
            booking_ref="6E-GOI-DEL-609",
            origin="Goa",
            destination="New Delhi",
            boarding_point="Manohar Intl Airport (GOX), Mopa",
            departure_at=f2_dep,
            arrival_at=f2_arr,
            seat_or_room="09A (Window)",
            gate_or_platform="Gate 04",
            amount=5720.0,
            currency="INR",
            qr_payload=f"TRIP+|FLIGHT|PNR8K4M9|IndiGo 6E-609|{f2_dep.isoformat()}",
            source_email_id="demo-msg-goa-flt-ret",
        ),
        Booking(
            user_id=user.id,
            mode=BookingMode.TRAIN,
            status=BookingStatus.CONFIRMED,
            operator="IRCTC Ajmer Shatabdi (12015)",
            pnr="2451890312",
            booking_ref="IRCTC-12015-99",
            origin="New Delhi",
            destination="Jaipur",
            boarding_point="New Delhi Railway Station (NDLS)",
            departure_at=t_past_dep,
            arrival_at=t_past_arr,
            seat_or_room="CC · C4 · 31",
            gate_or_platform="Platform 1",
            amount=985.0,
            currency="INR",
            qr_payload=f"TRIP+|TRAIN|2451890312|IRCTC 12015|{t_past_dep.isoformat()}",
            source_email_id="demo-msg-jaipur-train",
        ),
    ]

    for b in demo_bookings:
        db.add(b)
    await db.flush()

    trips_count = await recluster_user_trips(db, user.id)

    # Seed demo friends (Riya & Kabir) + initial chat & schedule items across trips
    trips = (await db.execute(select(Trip).where(Trip.user_id == user.id))).scalars().all()
    for trip in trips:
        owner = (
            await db.execute(
                select(TripMember).where(
                    TripMember.trip_id == trip.id,
                    TripMember.role == MemberRole.OWNER,
                )
            )
        ).scalars().first()
        riya = TripMember(
            trip_id=trip.id,
            name="Riya",
            email="riya@example.com",
            avatar_color="#EC4899",
            role=MemberRole.MEMBER,
        )
        kabir = TripMember(
            trip_id=trip.id,
            name="Kabir",
            email="kabir@example.com",
            avatar_color="#10B981",
            role=MemberRole.MEMBER,
        )
        db.add(riya)
        db.add(kabir)
        await db.flush()

        all_members = [m for m in [owner, riya, kabir] if m is not None]
        if all_members:
            # Re-split auto-seeded expenses equally among Aarav, Riya, and Kabir
            trip_expenses = (
                await db.execute(select(Expense).where(Expense.trip_id == trip.id))
            ).scalars().all()
            for exp in trip_expenses:
                per_person = round(exp.total_amount / len(all_members), 2)
                exp.split_between_json = json.dumps([
                    {
                        "member_id": m.id,
                        "member_name": m.name,
                        "share_amount": per_person,
                    }
                    for m in all_members
                ])

        db.add(
            ChatMessage(
                trip_id=trip.id,
                sender_name="Trip+ AI",
                sender_type=ChatSenderType.AI_AGENT,
                content=(
                    f"Welcome to **{trip.title}**! Tag `@trip+` to add treks or cafes "
                    f"(e.g. `@trip+ add Robber's Cave at 9 AM`) or attach a bill screenshot to auto-split."
                ),
            )
        )

        if trip.destination_city == "Dehradun":
            cafe_time = (h1_in + timedelta(hours=4)).isoformat()
            db.add(
                ScheduleItem(
                    trip_id=trip.id,
                    type=ScheduleItemType.FOOD,
                    title="Landour Bakehouse Brunch",
                    location="Landour, Mussoorie",
                    start_time_iso=cafe_time,
                    notes="Try the lemon cake & filter coffee",
                    added_by="Riya",
                    votes_count=3,
                )
            )

    await db.commit()
    return user, trips_count, len(demo_bookings)

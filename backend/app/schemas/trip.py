"""Trip, booking, member, schedule, chat, and expense response schemas."""

from datetime import datetime
from typing import Any
from pydantic import BaseModel, ConfigDict

from app.models.booking import BookingMode, BookingStatus
from app.models.chat_message import ChatSenderType
from app.models.schedule_item import ScheduleItemType
from app.models.trip import TripStatus
from app.models.trip_member import MemberRole
from app.schemas.auth import UserSummary
from app.schemas.llm import PlannedDaySlot


class BookingResponse(BaseModel):
    """Serialized booking record for frontend and offline cache."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str | None = None
    mode: BookingMode
    status: BookingStatus
    operator: str
    pnr: str | None = None
    booking_ref: str | None = None
    origin: str | None = None
    destination: str
    boarding_point: str | None = None
    departure_at: datetime
    arrival_at: datetime | None = None
    seat_or_room: str | None = None
    gate_or_platform: str | None = None
    amount: float | None = None
    currency: str
    emergency_helpline: str | None = None
    qr_payload: str


class TripMemberResponse(BaseModel):
    """Serialized trip member."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    name: str
    email: str | None = None
    avatar_color: str
    role: MemberRole
    joined_at: datetime
    id_doc_name: str | None = None
    id_doc_type: str | None = None
    id_doc_url: str | None = None


class ScheduleItemResponse(BaseModel):
    """Serialized schedule activity added via @trip+ or Groq Planner."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    day_number: int = 1
    calendar_date: str | None = None
    time_slot: str = "MORNING"
    exact_time: str | None = None
    start_time_iso: str | None = None
    type: ScheduleItemType
    title: str
    city_or_area: str | None = None
    location: str | None = None
    notes: str | None = None
    source: str = "CHAT_AGENT"
    linked_booking_id: str | None = None
    added_by: str
    votes_count: int


class ChatMessageResponse(BaseModel):
    """Serialized group chat message."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    sender_name: str
    sender_type: ChatSenderType
    content: str
    attachment_url: str | None = None
    structured_card_json: str | None = None
    created_at: datetime


class ExpenseSplitShare(BaseModel):
    member_id: str
    member_name: str
    share_amount: float


class ExpenseLineItem(BaseModel):
    name: str
    price: float


class ExpenseResponse(BaseModel):
    """Serialized expense with parsed split shares and line items."""

    id: str
    trip_id: str
    booking_id: str | None = None
    merchant_or_title: str
    category: str
    total_amount: float
    currency: str
    paid_by_member_id: str | None = None
    paid_by_name: str = "Owner"
    split_between: list[ExpenseSplitShare] = []
    receipt_image_url: str | None = None
    line_items: list[ExpenseLineItem] = []
    created_at: datetime


class SettlementInstruction(BaseModel):
    from_member_id: str
    from_name: str
    to_member_id: str
    to_name: str
    amount: float
    currency: str = "INR"


class MemberBalance(BaseModel):
    member_id: str
    name: str
    avatar_color: str
    paid_total: float
    owed_total: float
    net_balance: float


class BalancesResponse(BaseModel):
    trip_id: str
    total_trip_spend: float
    currency: str = "INR"
    member_balances: list[MemberBalance]
    settlements: list[SettlementInstruction]


class TripResponse(BaseModel):
    """Serialized clustered trip with nested bookings, members, schedule, and invite code."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    origin_city: str | None = None
    destination_city: str
    is_international: bool = False
    start_date: datetime | None = None
    end_date: datetime | None = None
    duration_days: int = 1
    travel_vibe: str | None = None
    budget_tier: str = "BALANCED"
    estimated_budget_per_person: str | None = None
    status: TripStatus
    missing_return_leg: bool
    missing_stay: bool
    invite_code: str
    checklist_items: list[dict] = []
    draft_suggestions: list[PlannedDaySlot] = []
    bookings: list[BookingResponse]
    members: list[TripMemberResponse] = []
    schedule_items: list[ScheduleItemResponse] = []


class TripsListResponse(BaseModel):
    """Top-level response for GET /api/trips."""

    user: UserSummary
    trips: list[TripResponse]

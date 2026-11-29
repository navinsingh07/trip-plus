"""Trip ORM model representing clustered itineraries."""

import enum
import secrets
import uuid
from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class TripStatus(str, enum.Enum):
    """Temporal lifecycle of a clustered or planned trip."""

    DRAFT_UNDATED = "DRAFT_UNDATED"
    UPCOMING = "UPCOMING"
    ACTIVE = "ACTIVE"
    PAST = "PAST"


class Trip(Base):
    """Clustered travel itinerary grouping one or more bookings."""

    __tablename__ = "trips"
    __table_args__ = (
        Index("ix_trips_user_status", "user_id", "status"),
        Index("ix_trips_user_start_date", "user_id", "start_date"),
    )

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    origin_city: Mapped[str | None] = mapped_column(String(120), nullable=True)
    destination_city: Mapped[str] = mapped_column(String(120), nullable=False)
    is_international: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    start_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    end_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_days: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    travel_vibe: Mapped[str | None] = mapped_column(String(160), nullable=True)
    budget_tier: Mapped[str] = mapped_column(String(24), nullable=False, default="BALANCED")
    estimated_budget_per_person: Mapped[str | None] = mapped_column(String(80), nullable=True)
    status: Mapped[TripStatus] = mapped_column(
        Enum(TripStatus, native_enum=False), nullable=False, default=TripStatus.UPCOMING
    )
    missing_return_leg: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    missing_stay: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    invite_code: Mapped[str] = mapped_column(
        String(16), nullable=False, default=lambda: secrets.token_urlsafe(6)
    )
    checklist_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    draft_suggestions_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )

    user = relationship("User", back_populates="trips")
    bookings = relationship("Booking", back_populates="trip", order_by="Booking.departure_at")
    members = relationship("TripMember", back_populates="trip", cascade="all, delete-orphan")
    chat_messages = relationship(
        "ChatMessage", back_populates="trip", cascade="all, delete-orphan", order_by="ChatMessage.created_at"
    )
    schedule_items = relationship(
        "ScheduleItem", back_populates="trip", cascade="all, delete-orphan", order_by="ScheduleItem.start_time_iso"
    )
    saved_spots = relationship("SavedSpot", back_populates="trip", cascade="all, delete-orphan")
    expenses = relationship("Expense", back_populates="trip", cascade="all, delete-orphan")

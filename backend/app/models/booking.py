"""Booking ORM model for extracted travel confirmations."""

import enum
import uuid
from datetime import datetime, timezone
from sqlalchemy import DateTime, Enum, Float, ForeignKey, Index, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class BookingMode(str, enum.Enum):
    """Supported travel, accommodation, and vault document modes."""

    FLIGHT = "FLIGHT"
    BUS = "BUS"
    TRAIN = "TRAIN"
    HOTEL = "HOTEL"
    EVENT_ACTIVITY = "EVENT_ACTIVITY"
    VISA = "VISA"
    INSURANCE = "INSURANCE"


class BookingStatus(str, enum.Enum):
    """Confirmation status of an individual booking."""

    CONFIRMED = "CONFIRMED"
    CANCELLED = "CANCELLED"
    DELAYED = "DELAYED"
    PENDING_BOOKING = "PENDING_BOOKING"
    ACTION_REQUIRED = "ACTION_REQUIRED"


class Booking(Base):
    """Individual flight, bus, train, or hotel confirmation."""

    __tablename__ = "bookings"
    __table_args__ = (
        UniqueConstraint("user_id", "source_email_id", name="uq_bookings_user_source_email"),
        Index("ix_bookings_user_pnr", "user_id", "pnr"),
        Index("ix_bookings_trip_departure", "trip_id", "departure_at"),
    )

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    trip_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("trips.id", ondelete="SET NULL"), nullable=True
    )
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    mode: Mapped[BookingMode] = mapped_column(Enum(BookingMode, native_enum=False), nullable=False)
    status: Mapped[BookingStatus] = mapped_column(
        Enum(BookingStatus, native_enum=False, length=32, create_constraint=False),
        nullable=False,
        default=BookingStatus.CONFIRMED,
    )
    operator: Mapped[str] = mapped_column(String(150), nullable=False)
    pnr: Mapped[str | None] = mapped_column(String(64), nullable=True)
    booking_ref: Mapped[str | None] = mapped_column(String(100), nullable=True)
    origin: Mapped[str | None] = mapped_column(String(150), nullable=True)
    destination: Mapped[str] = mapped_column(String(150), nullable=False)
    boarding_point: Mapped[str | None] = mapped_column(String(255), nullable=True)
    departure_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    arrival_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    seat_or_room: Mapped[str | None] = mapped_column(String(100), nullable=True)
    gate_or_platform: Mapped[str | None] = mapped_column(String(100), nullable=True)
    amount: Mapped[float | None] = mapped_column(Float, nullable=True)
    currency: Mapped[str] = mapped_column(String(10), nullable=False, default="INR")
    emergency_helpline: Mapped[str | None] = mapped_column(String(120), nullable=True)
    qr_payload: Mapped[str] = mapped_column(Text, nullable=False)
    source_email_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )

    user = relationship("User", back_populates="bookings")
    trip = relationship("Trip", back_populates="bookings")

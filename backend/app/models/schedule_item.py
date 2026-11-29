"""ScheduleItem ORM model for day-by-day planned and synced trip activities."""

import enum
import uuid
from datetime import datetime, timezone
from sqlalchemy import DateTime, Enum, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class ScheduleItemType(str, enum.Enum):
    """Supported itinerary activity types."""

    FLIGHT = "FLIGHT"
    TREK = "TREK"
    ACTIVITY = "ACTIVITY"
    FOOD = "FOOD"
    TRANSIT = "TRANSIT"
    STAY = "STAY"


class ScheduleItem(Base):
    """Day-by-day activity inside a Trip's chronological timeline."""

    __tablename__ = "schedule_items"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    trip_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False, index=True
    )
    day_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    calendar_date: Mapped[str | None] = mapped_column(String(16), nullable=True)
    time_slot: Mapped[str] = mapped_column(String(24), nullable=False, default="MORNING")
    exact_time: Mapped[str | None] = mapped_column(String(32), nullable=True)
    start_time_iso: Mapped[str | None] = mapped_column(String(64), nullable=True)
    type: Mapped[ScheduleItemType] = mapped_column(
        Enum(ScheduleItemType, native_enum=False), nullable=False, default=ScheduleItemType.ACTIVITY
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    city_or_area: Mapped[str | None] = mapped_column(String(150), nullable=True)
    location: Mapped[str | None] = mapped_column(String(255), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    source: Mapped[str] = mapped_column(String(32), nullable=False, default="CHAT_AGENT")
    linked_booking_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("bookings.id", ondelete="SET NULL"), nullable=True
    )
    added_by: Mapped[str] = mapped_column(String(120), nullable=False, default="Trip+ AI")
    votes_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )

    trip = relationship("Trip", back_populates="schedule_items")

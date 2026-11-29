"""Future-ready v2 ORM stub for Reels/Shorts extracted spots."""

import enum
import uuid
from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, Enum, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class SpotPlatform(str, enum.Enum):
    """Source platform for a saved travel inspiration spot."""

    INSTAGRAM = "INSTAGRAM"
    YOUTUBE = "YOUTUBE"
    MANUAL = "MANUAL"


class SpotCategory(str, enum.Enum):
    """Category of saved spot."""

    CAFE = "CAFE"
    ADVENTURE = "ADVENTURE"
    SIGHTSEEING = "SIGHTSEEING"
    STAY = "STAY"


class SavedSpot(Base):
    """v2 stub: Social inspiration spot linked to a trip."""

    __tablename__ = "saved_spots"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    trip_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False
    )
    added_by_user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    source_url: Mapped[str] = mapped_column(Text, nullable=False)
    platform: Mapped[SpotPlatform] = mapped_column(
        Enum(SpotPlatform, native_enum=False), nullable=False, default=SpotPlatform.MANUAL
    )
    place_name: Mapped[str] = mapped_column(String(255), nullable=False)
    category: Mapped[SpotCategory] = mapped_column(
        Enum(SpotCategory, native_enum=False), nullable=False, default=SpotCategory.SIGHTSEEING
    )
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    upvotes: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    is_locked: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)

    trip = relationship("Trip", back_populates="saved_spots")

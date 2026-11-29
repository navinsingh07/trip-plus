"""TripMember ORM model for group trip participants and invite links."""

import enum
import uuid
from datetime import datetime, timezone
from sqlalchemy import DateTime, Enum, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class MemberRole(str, enum.Enum):
    """Role of a member inside a trip workspace."""

    OWNER = "OWNER"
    MEMBER = "MEMBER"


class TripMember(Base):
    """Represents a user or invited friend participating in a Trip."""

    __tablename__ = "trip_members"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    trip_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    avatar_color: Mapped[str] = mapped_column(String(32), nullable=False, default="#0284C7")
    role: Mapped[MemberRole] = mapped_column(
        Enum(MemberRole, native_enum=False), nullable=False, default=MemberRole.MEMBER
    )
    joined_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    id_doc_name: Mapped[str | None] = mapped_column(String(180), nullable=True)
    id_doc_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    id_doc_url: Mapped[str | None] = mapped_column(Text, nullable=True)

    trip = relationship("Trip", back_populates="members")

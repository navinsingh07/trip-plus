"""ChatMessage ORM model for group chat and @trip+ AI action cards."""

import enum
import uuid
from datetime import datetime, timezone
from sqlalchemy import DateTime, Enum, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class ChatSenderType(str, enum.Enum):
    """Distinguishes human messages, @trip+ AI replies, and centered system event pills."""

    USER = "USER"
    AI_AGENT = "AI_AGENT"
    SYSTEM_EVENT = "SYSTEM_EVENT"


class ChatMessage(Base):
    """Group chat message or @trip+ structured card inside a Trip."""

    __tablename__ = "chat_messages"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    trip_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False, index=True
    )
    sender_name: Mapped[str] = mapped_column(String(120), nullable=False)
    sender_type: Mapped[ChatSenderType] = mapped_column(
        Enum(ChatSenderType, native_enum=False), nullable=False, default=ChatSenderType.USER
    )
    content: Mapped[str] = mapped_column(Text, nullable=False)
    attachment_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    structured_card_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )

    trip = relationship("Trip", back_populates="chat_messages")

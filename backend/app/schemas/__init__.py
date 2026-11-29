"""Pydantic schemas package."""

from app.schemas.auth import GoogleLoginResponse, UserSummary
from app.schemas.llm import DraftEmailRequest, DraftEmailResponse, ExtractedBooking
from app.schemas.sync import SyncResponse
from app.schemas.trip import BookingResponse, TripResponse, TripsListResponse

__all__ = [
    "BookingResponse",
    "DraftEmailRequest",
    "DraftEmailResponse",
    "ExtractedBooking",
    "GoogleLoginResponse",
    "SyncResponse",
    "TripResponse",
    "TripsListResponse",
    "UserSummary",
]

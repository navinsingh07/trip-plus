"""Sync response schemas."""

from datetime import datetime
from pydantic import BaseModel


class SyncResponse(BaseModel):
    """Summary returned after POST /api/sync."""

    status: str
    emails_scanned: int
    new_bookings_extracted: int
    cancellations_matched: int
    trips_clustered: int
    last_synced_at: datetime

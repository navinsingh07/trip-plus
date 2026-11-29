"""Authentication and user session schemas."""

from datetime import datetime
from pydantic import BaseModel, ConfigDict


class GoogleLoginResponse(BaseModel):
    """Response containing Google OAuth2 consent URL."""

    auth_url: str


class UserSummary(BaseModel):
    """Public user summary returned to the frontend."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    name: str | None = None
    is_demo: bool
    last_synced_at: datetime | None = None

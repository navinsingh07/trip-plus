"""Google OAuth2 and read-only Gmail API integration."""

import base64
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build

from app.config import get_settings
from app.models.user import User
from app.services.parser_service import build_llm_envelope, extract_pdf_text

GMAIL_SCOPES = [
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/userinfo.profile",
    "openid",
]

GMAIL_SEARCH_QUERY = (
    'newer_than:180d '
    'subject:(booking OR ticket OR PNR OR itinerary OR "boarding pass" OR confirmation '
    'OR reservation OR flight OR bus OR train OR hotel OR check-in) '
    '-category:promotions -category:social '
    '-subject:(OTP OR "verification code" OR password OR Zomato OR Swiggy OR Blinkit '
    'OR Zepto OR Instamart OR Uber OR Ola OR Rapido OR "order delivered" OR invoice)'
)


@dataclass
class ParsedGmailMessage:
    """Normalized Gmail message ready for Groq extraction."""

    message_id: str
    envelope_text: str


def _oauth_client_config() -> dict[str, Any]:
    settings = get_settings()
    return {
        "web": {
            "client_id": settings.google_client_id,
            "client_secret": settings.google_client_secret,
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
            "redirect_uris": [settings.google_redirect_uri],
        }
    }


def create_google_auth_url(state: str = "trip-plus") -> str:
    """Generate Google OAuth2 consent URL requesting gmail.readonly."""
    settings = get_settings()
    flow = Flow.from_client_config(_oauth_client_config(), scopes=GMAIL_SCOPES)
    flow.redirect_uri = settings.google_redirect_uri
    auth_url, _ = flow.authorization_url(
        access_type="offline",
        include_granted_scopes="true",
        prompt="consent",
        state=state,
    )
    return auth_url


def exchange_code_for_user_info(code: str) -> dict[str, Any]:
    """Exchange OAuth authorization code for tokens and Google profile."""
    settings = get_settings()
    flow = Flow.from_client_config(_oauth_client_config(), scopes=GMAIL_SCOPES)
    flow.redirect_uri = settings.google_redirect_uri
    flow.fetch_token(code=code)
    creds = flow.credentials

    oauth2_service = build("oauth2", "v2", credentials=creds, cache_discovery=False)
    profile = oauth2_service.userinfo().get().execute()

    return {
        "email": profile["email"],
        "name": profile.get("name"),
        "access_token": creds.token,
        "refresh_token": creds.refresh_token,
        "token_expiry": creds.expiry.replace(tzinfo=timezone.utc) if creds.expiry else None,
    }


def _credentials_for_user(user: User) -> Credentials:
    settings = get_settings()
    creds = Credentials(
        token=user.access_token,
        refresh_token=user.refresh_token,
        token_uri="https://oauth2.googleapis.com/token",
        client_id=settings.google_client_id,
        client_secret=settings.google_client_secret,
        scopes=GMAIL_SCOPES,
    )
    if creds.expired and creds.refresh_token:
        creds.refresh(Request())
        user.access_token = creds.token
        if creds.expiry:
            user.token_expiry = creds.expiry.replace(tzinfo=timezone.utc)
    return creds


def _decode_b64url(data: str) -> bytes:
    padded = data + "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(padded.encode("utf-8"))


def _walk_parts(
    service: Any,
    message_id: str,
    part: dict[str, Any],
    plain_parts: list[str],
    html_parts: list[str],
    pdf_texts: list[str],
) -> None:
    mime_type = part.get("mimeType", "")
    body = part.get("body", {})

    if mime_type == "text/plain" and body.get("data"):
        plain_parts.append(_decode_b64url(body["data"]).decode("utf-8", errors="ignore"))
    elif mime_type == "text/html" and body.get("data"):
        html_parts.append(_decode_b64url(body["data"]).decode("utf-8", errors="ignore"))
    elif mime_type == "application/pdf":
        raw_bytes: bytes | None = None
        if body.get("data"):
            raw_bytes = _decode_b64url(body["data"])
        elif body.get("attachmentId"):
            att = (
                service.users()
                .messages()
                .attachments()
                .get(userId="me", messageId=message_id, id=body["attachmentId"])
                .execute()
            )
            if att.get("data"):
                raw_bytes = _decode_b64url(att["data"])
        if raw_bytes:
            extracted = extract_pdf_text(raw_bytes)
            if extracted:
                pdf_texts.append(extracted)

    for sub in part.get("parts", []) or []:
        _walk_parts(service, message_id, sub, plain_parts, html_parts, pdf_texts)


def fetch_candidate_travel_emails(
    user: User, existing_email_ids: set[str]
) -> list[ParsedGmailMessage]:
    """Query Gmail for travel confirmations, skipping already-processed message IDs."""
    settings = get_settings()
    creds = _credentials_for_user(user)
    service = build("gmail", "v1", credentials=creds, cache_discovery=False)

    listed = (
        service.users()
        .messages()
        .list(userId="me", q=GMAIL_SEARCH_QUERY, maxResults=settings.gmail_max_results)
        .execute()
    )
    messages = listed.get("messages", []) or []

    parsed_results: list[ParsedGmailMessage] = []
    for item in messages:
        msg_id = item["id"]
        if msg_id in existing_email_ids:
            continue

        full = (
            service.users()
            .messages()
            .get(userId="me", id=msg_id, format="full")
            .execute()
        )
        payload = full.get("payload", {})
        headers = {h["name"].lower(): h["value"] for h in payload.get("headers", [])}
        subject = headers.get("subject", "")
        sender = headers.get("from", "")
        date_str = headers.get("date", "")

        plain_parts: list[str] = []
        html_parts: list[str] = []
        pdf_texts: list[str] = []
        _walk_parts(service, msg_id, payload, plain_parts, html_parts, pdf_texts)

        envelope = build_llm_envelope(
            subject=subject,
            sender=sender,
            email_date=date_str,
            plain_body="\n".join(plain_parts),
            html_body="\n".join(html_parts),
            pdf_texts=pdf_texts,
        )
        parsed_results.append(ParsedGmailMessage(message_id=msg_id, envelope_text=envelope))

    return parsed_results

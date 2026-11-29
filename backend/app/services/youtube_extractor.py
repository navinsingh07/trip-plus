"""YouTube Video & Shorts spot extractor powered by Google Gemini (google-genai)."""

import json
import re
from typing import Literal
from google import genai
from google.genai import types
from pydantic import BaseModel

from app.config import get_settings

YOUTUBE_URL_PATTERN = re.compile(
    r"(https?://(?:www\.|m\.)?(?:youtube\.com/(?:watch\?[^\s]*v=|shorts/)|youtu\.be/)([A-Za-z0-9_-]{11})(?:[^\s]*)?)",
    re.IGNORECASE,
)


class YouTubeSpot(BaseModel):
    type: Literal["ACTIVITY", "FOOD", "STAY", "TREK"] = "ACTIVITY"
    title: str
    city_or_area: str
    suggested_day: int = 1
    suggested_time_slot: Literal["MORNING", "AFTERNOON", "EVENING"] = "AFTERNOON"
    estimated_cost_note: str = ""
    why_recommended: str = ""


class YouTubeExtractionResult(BaseModel):
    intent: Literal["EXTRACT_YOUTUBE_SPOTS"] = "EXTRACT_YOUTUBE_SPOTS"
    source_type: Literal["YOUTUBE_SHORT", "YOUTUBE_VIDEO"] = "YOUTUBE_VIDEO"
    video_title: str
    video_location: str
    is_relevant_to_trip: bool = True
    mismatch_reason: str = ""
    spots: list[YouTubeSpot] = []
    agent_reply_text: str


def extract_youtube_url(text: str) -> tuple[str, str, bool] | None:
    """Detect any YouTube watch, youtu.be, or Shorts URL and normalize it."""
    match = YOUTUBE_URL_PATTERN.search(text or "")
    if not match:
        return None
    raw_url = match.group(1)
    video_id = match.group(2)
    is_short = "/shorts/" in raw_url.lower()
    normalized = f"https://www.youtube.com/watch?v={video_id}"
    return normalized, video_id, is_short


async def extract_spots_from_youtube(
    youtube_url: str,
    is_short: bool,
    destination_city: str,
    duration_days: int,
    budget_tier: str,
) -> YouTubeExtractionResult:
    """Analyze a YouTube video or Short with Gemini and check relevance to the active trip."""
    settings = get_settings()
    if not settings.gemini_api_key.strip():
        raise RuntimeError(
            "Video extraction requires GEMINI_API_KEY in backend/.env."
        )

    client = genai.Client(api_key=settings.gemini_api_key.strip())
    source_kind = "YOUTUBE_SHORT" if is_short else "YOUTUBE_VIDEO"

    prompt = f"""You are Trip+, an expert travel planner.
Watch this YouTube video ({source_kind}) and extract the specific places, restaurants, cafes, stays, treks, or activities featured in it.

Active Trip Context:
- Destination: {destination_city}
- Duration: {duration_days} days
- Budget Tier: {budget_tier}

Relevance Check Rule (CRITICAL):
- Determine the primary city/country featured in the video (`video_location`).
- Set `is_relevant_to_trip = false` whenever the places in the video are in a completely different city or country from `{destination_city}` (for example, if the active trip is Germany and the video covers Singapore).
- When `is_relevant_to_trip` is false, set `mismatch_reason` to a clear sentence like: "This video is about <video_location>, which is not relevant to your {destination_city} trip."
- Clamp `suggested_day` between 1 and {max(1, duration_days)}.
- Keep `why_recommended` concise (under 12 words).
- Set `agent_reply_text` to a friendly summary for the user (do not mention Gemini or Groq; refer to yourself as Trip+)."""

    contents = [
        types.Content(
            role="user",
            parts=[
                types.Part(
                    file_data=types.FileData(
                        file_uri=youtube_url,
                        mime_type="video/webm",
                    )
                ),
                types.Part.from_text(text=prompt),
            ],
        )
    ]

    config = types.GenerateContentConfig(
        response_mime_type="application/json",
        response_schema=YouTubeExtractionResult,
        temperature=0.2,
    )

    last_exc: Exception | None = None
    for model_name in (settings.gemini_model, settings.gemini_fallback_model):
        try:
            resp = await client.aio.models.generate_content(
                model=model_name,
                contents=contents,
                config=config,
            )
            raw_text = (resp.text or "").strip()
            return YouTubeExtractionResult.model_validate(json.loads(raw_text))
        except Exception as exc:
            last_exc = exc
            continue

    raise RuntimeError(f"Could not analyze this video right now: {last_exc}")

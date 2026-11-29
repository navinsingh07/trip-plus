"""Groq LLM client for strict-JSON booking extraction and email drafting."""

import json
import re
from groq import AsyncGroq, BadRequestError

from app.config import get_settings
from app.models.booking import Booking
from app.schemas.llm import (
    DraftEmailRequest,
    DraftEmailResponse,
    ExtractedBooking,
    PlannedTripOutput,
    TripAgentCommand,
    TripPlanRequest,
    VisionBillExtraction,
)

EXTRACTION_SYSTEM_PROMPT = """You are Trip+ Extraction Engine. Your job is to extract structured travel booking or cancellation data from an email and/or its PDF ticket text.

Rules:
1. Return ONLY a valid JSON object matching the exact schema below.
2. If the email is NOT a confirmed/delayed/cancelled Flight, Bus, Train, Hotel, Event/Activity, e-Visa, or Travel Insurance document (e.g., it is a promotional newsletter, cab receipt, food delivery, or OTP), set "is_travel_booking": false and leave other fields null.
3. Use ISO-8601 format with timezone offset (e.g., "2026-12-10T06:30:00+05:30") for departure_at and arrival_at. Default to +05:30 (IST) if Indian locations are detected without an explicit timezone.
4. For HOTEL bookings, set "origin": null, "departure_at" to check-in timestamp, and "arrival_at" to check-out timestamp.
5. For EVENT_ACTIVITY, VISA, or INSURANCE documents, set "mode" accordingly, put the policy/visa/ticket ID in "pnr", and extract any "emergency_helpline" phone/email if present.
6. If the email is a cancellation notice, set "status": "CANCELLED" and "is_cancellation": true, and extract the PNR/operator so it can be matched to the original booking.
7. Construct "qr_payload" as a compact pipe-delimited string if no raw barcode string is present: "TRIP+|{mode}|{pnr}|{operator}|{departure_at}".

Schema:
{
  "is_travel_booking": boolean,
  "is_cancellation": boolean,
  "mode": "FLIGHT" | "BUS" | "TRAIN" | "HOTEL" | "EVENT_ACTIVITY" | "VISA" | "INSURANCE" | null,
  "status": "CONFIRMED" | "CANCELLED" | "DELAYED" | null,
  "operator": string | null,
  "pnr": string | null,
  "booking_ref": string | null,
  "origin": string | null,
  "destination": string | null,
  "boarding_point": string | null,
  "departure_at": string | null,
  "arrival_at": string | null,
  "seat_or_room": string | null,
  "gate_or_platform": string | null,
  "amount": number | null,
  "currency": string | null,
  "emergency_helpline": string | null,
  "qr_payload": string | null
}"""

EMAIL_DRAFTER_SYSTEM_PROMPT = """You are Trip+ Concierge. Draft a concise, polite, ready-to-send email to a hotel front desk or transport operator based on the booking details and scenario provided.

Return ONLY valid JSON:
{
  "subject": "string (include PNR/booking_ref and context)",
  "body": "string (clear, polite, under 120 words, with placeholders like [Your Name] only if missing)",
  "recipient_hint": "string (e.g., 'Hotel Front Desk' or 'Operator Support')"
}"""


def _get_groq_client() -> AsyncGroq:
    settings = get_settings()
    if not settings.groq_api_key:
        raise RuntimeError("GROQ_API_KEY is not configured.")
    return AsyncGroq(api_key=settings.groq_api_key)


async def extract_booking_from_text(envelope_text: str) -> ExtractedBooking:
    """Call Groq llama-3.3-70b-versatile in strict JSON mode to extract a booking."""
    settings = get_settings()
    client = _get_groq_client()

    completion = await client.chat.completions.create(
        model=settings.groq_model,
        temperature=0.1,
        response_format={"type": "json_object"},
        messages=[
            {"role": "system", "content": EXTRACTION_SYSTEM_PROMPT},
            {"role": "user", "content": envelope_text},
        ],
    )
    raw = completion.choices[0].message.content or "{}"
    data = json.loads(raw)
    return ExtractedBooking.model_validate(data)


async def draft_booking_email(
    booking: Booking, req: DraftEmailRequest
) -> DraftEmailResponse:
    """Draft a delay, late check-in, or cancellation inquiry email via Groq."""
    settings = get_settings()
    client = _get_groq_client()

    user_prompt = (
        f"Scenario: {req.scenario}\n"
        f"Delay minutes: {req.delay_minutes or 'unspecified'}\n"
        f"Custom note: {req.custom_note or 'none'}\n"
        f"Booking Mode: {booking.mode.value}\n"
        f"Operator: {booking.operator}\n"
        f"PNR / Ref: {booking.pnr or booking.booking_ref or 'N/A'}\n"
        f"Route / City: {booking.origin or 'N/A'} -> {booking.destination}\n"
        f"Boarding / Property: {booking.boarding_point or 'N/A'}\n"
        f"Scheduled Time: {booking.departure_at.isoformat()}\n"
    )

    completion = await client.chat.completions.create(
        model=settings.groq_model,
        temperature=0.2,
        response_format={"type": "json_object"},
        messages=[
            {"role": "system", "content": EMAIL_DRAFTER_SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
    )
    raw = completion.choices[0].message.content or "{}"
    data = json.loads(raw)
    return DraftEmailResponse(
        booking_id=booking.id,
        subject=data.get("subject", f"Regarding Booking {booking.pnr or ''}".strip()),
        body=data.get("body", ""),
        recipient_hint=data.get("recipient_hint", f"{booking.operator} Support"),
    )


BILL_OCR_SYSTEM_PROMPT = """You are Trip+ Receipt OCR Engine. Extract structured expense data from the provided bill/receipt image.

Return ONLY valid JSON matching this exact schema:
{
  "is_valid_bill": boolean,
  "merchant_name": "string",
  "date": "YYYY-MM-DD or null",
  "items": [{"name": "string", "price": number}],
  "tax_or_tip": number,
  "total_amount": number,
  "currency": "INR" | "USD" | "EUR" | string,
  "category": "FOOD" | "CAB" | "STAY" | "ACTIVITY" | "OTHER"
}

Rules:
- Default currency to "INR" if ₹ or Rs or Indian restaurant/cab/hotel is visible.
- If the image is NOT a receipt/bill/invoice, set "is_valid_bill": false and "total_amount": 0."""


async def extract_bill_from_image(
    image_data_url: str, hint_text: str | None = None
) -> VisionBillExtraction:
    """Use Groq qwen/qwen3.8-27b vision model to extract receipt items & total."""
    settings = get_settings()
    client = _get_groq_client()

    user_content: list[dict] = [
        {
            "type": "text",
            "text": f"Extract this receipt into JSON. User note: {hint_text or 'none'}",
        },
        {
            "type": "image_url",
            "image_url": {"url": image_data_url},
        },
    ]

    completion = await client.chat.completions.create(
        model=settings.groq_vision_model,
        temperature=0.1,
        response_format={"type": "json_object"},
        messages=[
            {"role": "system", "content": BILL_OCR_SYSTEM_PROMPT},
            {"role": "user", "content": user_content},
        ],
    )
    raw = completion.choices[0].message.content or "{}"
    data = json.loads(raw)
    return VisionBillExtraction.model_validate(data)


AGENT_COMMAND_SYSTEM_PROMPT = """You are @trip+, a fast, helpful group trip AI assistant.
Classify the user's message strictly into ONE of four intents: MODIFY_SCHEDULE, ADD_EXPENSE, SUGGEST_OPTIONS, or QUERY_TRIP.

Return ONLY valid JSON matching this exact schema:
{
  "intent": "MODIFY_SCHEDULE" | "ADD_EXPENSE" | "SUGGEST_OPTIONS" | "QUERY_TRIP",
  "schedule_operations": [
    {
      "action": "REMOVE" | "ADD" | "UPDATE",
      "target_item_id": "exact UUID string from Current Schedule Items (required for REMOVE and UPDATE, null for ADD)",
      "day_number": integer | null,
      "time_slot": "MORNING" | "AFTERNOON" | "EVENING" | "NIGHT" | null,
      "exact_time": "string (e.g., '01:00 PM') or null",
      "type": "FLIGHT" | "TREK" | "ACTIVITY" | "FOOD" | "TRANSIT" | "STAY" | null,
      "title": "string or null",
      "city_or_area": "string or null",
      "location_address": "string or null",
      "notes": "string or null"
    }
  ],
  "expense": {
    "merchant_or_title": "string (e.g., 'Food Expense', 'Cab to Airport')",
    "total_amount": number,
    "currency": "INR" | "USD" | "EUR" | string,
    "category": "FOOD" | "CAB" | "STAY" | "ACTIVITY" | "OTHER",
    "paid_by_name": "string or null",
    "split_equally": true
  } | null,
  "quick_chips": ["string (up to 3 short follow-up chips)"],
  "cards": [
    {
      "type": "STAY" | "ACTIVITY" | "FOOD",
      "title": "string",
      "subtitle": "string (area & style)",
      "price_or_meta": "string (e.g. '₹1,200 / person • 4.7★')",
      "day_number": integer,
      "time_slot": "MORNING" | "AFTERNOON" | "EVENING" | "NIGHT"
    }
  ],
  "agent_reply_text": "string (short, friendly confirmation under 40 words)"
}

Strict Disambiguation Rules:
1. ADD_EXPENSE: HIGHEST PRIORITY. Trigger WHENEVER the message contains a currency symbol ($, ₹, €, Rs, INR, USD) or spending keywords ("expense", "spent", "paid", "split", "bill") paired with an amount — EVEN IF the user writes "add $400 for hotel booking" or "add 850 cab". Use currency="USD" for "$", "INR" for "₹"/"Rs"/"INR". Set "schedule_operations": [], "cards": [], and populate "expense".
2. SUGGEST_OPTIONS: Trigger when the user asks for recommendations/suggestions/ideas (e.g. "suggest 3 cafes in Dehradun", "best stays in Hanoi", "what to do on Day 2"). Return 3 concrete options in "cards", 2-3 "quick_chips", and set "schedule_operations": [], "expense": null.
3. MODIFY_SCHEDULE: Trigger when the user explicitly asks to ADD, REMOVE, replace, or UPDATE activities/places/treks/restaurants in the day plan. Set "expense": null, "cards": [].
4. QUERY_TRIP: General questions about the trip. Set "schedule_operations": [], "cards": [], "expense": null."""


async def parse_trip_agent_command(
    content: str,
    destination_city: str,
    start_date_iso: str,
    end_date_iso: str,
    current_time_iso: str,
    schedule_items: list[dict] | None = None,
) -> TripAgentCommand:
    """Use Groq openai/gpt-oss-120b to parse @trip+ chat commands into schedule operations or expenses."""
    settings = get_settings()
    client = _get_groq_client()

    items_json = json.dumps(schedule_items or [], ensure_ascii=False)
    prompt = (
        f"Trip Destination: {destination_city}\n"
        f"Trip Window: {start_date_iso} to {end_date_iso}\n"
        f"Current Time: {current_time_iso}\n"
        f"Current Schedule Items (use exact id for REMOVE/UPDATE): {items_json}\n"
        f"User Message: {content}\n"
    )

    completion = await client.chat.completions.create(
        model=settings.groq_fast_model,
        temperature=0.1,
        response_format={"type": "json_object"},
        messages=[
            {"role": "system", "content": AGENT_COMMAND_SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
    )
    raw = completion.choices[0].message.content or "{}"
    data = json.loads(raw)
    return TripAgentCommand.model_validate(data)


TRIP_PLANNER_SYSTEM_PROMPT = """You are Trip+ Date-Aware Itinerary Architect.
Given an origin city, destination (city or country), budget tier (VALUE | BALANCED | LUXURY), Day 1..Day X calendar dates (or "UNDATED" if dates are not decided yet), and travel vibe, design a practical, realistic day-by-day travel itinerary.

Rules:
1. Return ONLY valid JSON matching the exact schema below.
2. Cover EVERY day from Day 1 to Day X. If calendar dates are provided, use the exact calendar_date strings; if UNDATED, set "calendar_date": null.
3. Adapt accommodation neighborhoods, transport modes, dining, and activities strictly to the selected budget_tier:
   - VALUE: Hostels/budget guesthouses, buses/trains/local metro, street food & free/low-cost sights.
   - BALANCED: Mid-range boutique hotels, mix of flights/trains/cabs, popular cafes & paid experiences.
   - LUXURY: 4/5-star resorts, direct flights/private transfers, fine dining & curated private tours.
4. Include realistic per-activity cost estimates in INR inside each item's "notes" (e.g., "Est. ₹1,200/person · ..."), and return "estimated_budget_per_person" in INR (e.g., "₹35,000 – ₹45,000").
5. Include logical multi-city routing if the destination is a country/region (e.g., Hanoi -> Ha Long Bay -> Da Nang / Hoi An for Vietnam) and keep 3 to 4 crisp slots per day across MORNING, AFTERNOON, EVENING, NIGHT.

Schema:
{
  "trip_title": "string (e.g. 'Vietnam Explorer' or 'Manali Escape')",
  "route_summary": "string (e.g. 'New Delhi -> Hanoi -> Ha Long Bay -> Da Nang')",
  "estimated_budget_per_person": "string (e.g. '₹38,000 – ₹48,000')",
  "items": [
    {
      "day_number": integer,
      "calendar_date": "YYYY-MM-DD" | null,
      "time_slot": "MORNING" | "AFTERNOON" | "EVENING" | "NIGHT",
      "exact_time": "string (e.g. '09:30 AM')",
      "type": "FLIGHT" | "TRANSIT" | "STAY" | "ACTIVITY" | "TREK" | "FOOD",
      "title": "string",
      "city_or_area": "string",
      "location_address": "string",
      "notes": "string (include Est. ₹ cost)"
    }
  ]
}"""


def _parse_json_response(raw: str) -> dict:
    """Parse JSON from LLM output, stripping markdown fences if present."""
    text = (raw or "{}").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", text, re.DOTALL)
        if match:
            return json.loads(match.group(0))
        raise


async def generate_date_aware_trip_plan(
    req: TripPlanRequest, day_dates: list[tuple[int, str | None]]
) -> PlannedTripOutput:
    """Use Groq openai/gpt-oss-120b to generate a complete day-by-day itinerary."""
    settings = get_settings()
    client = _get_groq_client()

    calendar_guide = "\n".join(
        f"Day {d}: {dt if dt else 'UNDATED (set calendar_date to null)'}"
        for d, dt in day_dates
    )
    user_prompt = (
        f"Origin City: {req.origin_city}\n"
        f"Destination: {req.destination}\n"
        f"International Trip: {req.is_international}\n"
        f"Budget Tier: {req.budget_tier}\n"
        f"Duration: {req.duration_days} days\n"
        f"Travel Vibe: {req.travel_vibe or 'Balanced sightseeing, nature & local food'}\n"
        f"Exact Calendar Dates:\n{calendar_guide}\n"
    )
    messages = [
        {"role": "system", "content": TRIP_PLANNER_SYSTEM_PROMPT},
        {"role": "user", "content": user_prompt},
    ]

    try:
        completion = await client.chat.completions.create(
            model=settings.groq_fast_model,
            temperature=0.3,
            max_completion_tokens=4096,
            response_format={"type": "json_object"},
            messages=messages,
        )
    except BadRequestError:
        # Fallback if Groq strict json_validate_failed triggers on reasoning output
        completion = await client.chat.completions.create(
            model=settings.groq_fast_model,
            temperature=0.3,
            max_completion_tokens=4096,
            messages=messages,
        )

    raw = completion.choices[0].message.content or "{}"
    data = _parse_json_response(raw)
    return PlannedTripOutput.model_validate(data)

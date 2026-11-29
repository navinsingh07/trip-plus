# Trip+ — System Architecture & Technical Blueprint

> **Document Status:** Architecture Specification (Pre-Implementation)  
> **Target Stack:** Next.js (App Router, TypeScript, Tailwind CSS) · FastAPI (Python) · Groq (`llama-3.3-70b-versatile`) · SQLite (`aiosqlite` + SQLAlchemy) · Offline `localStorage`

---

## 1. System Architecture Overview

**Trip+** is a zero-input travel organizer that converts scattered email confirmations and PDF tickets into clustered trip timelines and 100% offline-accessible Gate Passes.

### 1.1 End-to-End Data Flow & Demo Mode Bypass

```text
+-----------------------------------------------------------------------------------+
|                                  USER / BROWSER                                   |
|  Next.js App Router (TypeScript + Tailwind + Lucide + qrcode.react)               |
|                                                                                   |
|  [ / Onboarding ]                         [ /dashboard Workspace ]                |
|   - Connect Google (OAuth)                 - Trip Timeline Cards                  |
|   - Try Demo Mode (Bypass)                 - Missing-Leg Nudges                   |
|                                            - High-Contrast Offline Gate Pass      |
|                                            - Maps Deep Links & WhatsApp Share     |
|                                                       ^                           |
|                                                       | (Cache-First Hydration)   |
|                                            +----------v-----------+               |
|                                            | Browser localStorage |               |
|                                            | trip_plus_trips_v1   |               |
|                                            +----------------------+               |
+------------------------+------------------------------+---------------------------+
                         | HTTPS / REST JSON            | Demo Mode Bypass
                         v                              v
+-----------------------------------------------------------------------------------+
|                               FASTAPI BACKEND (Python)                            |
|                                                                                   |
|  +-----------------------+    +------------------------+    +------------------+  |
|  | Auth Router           |    | Sync & Trips Routers   |    | Demo Seed Router |  |
|  | /auth/google/login    |    | /api/sync              |    | /api/demo/seed   |  |
|  | /auth/google/callback |    | /api/trips             |    +--------+---------+  |
|  +-----------+-----------+    | /api/bookings/{id}/... |             |            |
|              |                +-----------+------------+             |            |
|              v                            |                          |            |
|  +-----------------------+                v                          |            |
|  | Google OAuth2 Client  |    +------------------------+             |            |
|  | Scope: gmail.readonly |    | Gmail Fetch & Sanitize |             |            |
|  +-----------+-----------+    | - Gmail Query Filter   |             |            |
|              |                | - pypdf (<= 2 pages)   |             |            |
|              +--------------->| - BS4 HTML Stripper    |             |            |
|                               | - 6,000-char Truncate  |             |            |
|                               +-----------+------------+             |            |
|                                           |                          |            |
|                                           v                          |            |
|                               +------------------------+             |            |
|                               | Groq Extraction Engine |             |            |
|                               | llama-3.3-70b-versatile|             |            |
|                               | Strict JSON Mode       |             |            |
|                               +-----------+------------+             |            |
|                                           |                          |            |
|                                           v                          |            |
|                               +------------------------+             |            |
|                               | Trip Clustering Engine |<------------+            |
|                               | - Cancellation Match   |  (Seeds realistic Indian |
|                               | - 48h/City Windowing   |   trips: Delhi-Dehradun  |
|                               | - Missing-Leg Detector |   FlixBus + Hotel,       |
|                               +-----------+------------+   Delhi-Goa Flight+Stay) |
|                                           |                                       |
|                                           v                                       |
|                               +------------------------+                          |
|                               | SQLAlchemy Async ORM   |                          |
|                               | (SQLite via aiosqlite) |                          |
|                               +------------------------+                          |
+-----------------------------------------------------------------------------------+
          ^                                                       ^
          |                                                       |
+---------+---------+                                   +---------+---------+
|   Google Gmail    |                                   |     Groq Cloud    |
|   REST API v1     |                                   |    Inference API  |
+-------------------+                                   +-------------------+
```

### 1.2 Key Architectural Principles
1. **Least-Privilege Read-Only Access:** Requests only `https://www.googleapis.com/auth/gmail.readonly`. Never sends, modifies, or deletes user emails.
2. **Token-Disciplined AI Pipeline:** Raw emails are aggressively sanitized (`beautifulsoup4`), PDF attachments are capped at 2 pages (`pypdf`), and payloads are truncated to 6,000 characters before calling Groq.
3. **Offline-First Gate Pass Reliability:** Boarding passes, PNRs, and QR codes are cached in `localStorage` upon every sync so `/dashboard` renders instantaneously with zero network connectivity.
4. **Zero-Config Local Persistence with Clean Postgres Upgrade Path:** Uses SQLite (`aiosqlite`) with SQLAlchemy 2.0 `DeclarativeBase`, string-based UUID primary keys, and timezone-aware ISO timestamps so migrating to PostgreSQL (`asyncpg`) requires only changing `DATABASE_URL`.
5. **Instant Demo Mode:** `/api/demo/seed` bypasses OAuth and Gmail entirely, populating deterministic Indian travel itineraries (e.g., *Delhi → Dehradun FlixBus + Zostel/Hotel*, *Delhi → Goa IndiGo Flight + Beach Resort*) for zero-friction evaluation.

---

## 2. Directory & File Structure

```text
trip-plus/
├── architecture.md                     # This technical blueprint
├── .gitignore
│
├── backend/
│   ├── .env.example                    # GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GROQ_API_KEY, DATABASE_URL
│   ├── requirements.txt                # fastapi, uvicorn, sqlalchemy, aiosqlite, groq, pypdf, beautifulsoup4, google-auth*
│   └── app/
│       ├── __init__.py
│       ├── main.py                     # FastAPI app init, CORS middleware, router registration, DB lifespan
│       ├── config.py                   # Pydantic BaseSettings for env vars & constants
│       ├── database.py                 # Async engine, async_sessionmaker, Base, get_db dependency
│       ├── models/
│       │   ├── __init__.py
│       │   ├── user.py                 # User ORM model (OAuth tokens, sync state, is_demo)
│       │   ├── trip.py                 # Trip ORM model (clustered window, status, missing-leg flags)
│       │   ├── booking.py              # Booking ORM model (mode, PNR, timestamps, QR payload)
│       │   ├── saved_spot.py           # [v2 Stub] Reels/Shorts extracted places + upvotes
│       │   └── expense.py              # [v2 Stub] Auto-seeded & manual split expenses
│       ├── schemas/
│       │   ├── __init__.py
│       │   ├── auth.py                 # OAuth response & user session schemas
│       │   ├── trip.py                 # TripResponse, BookingResponse, MissingLegFlags
│       │   ├── sync.py                 # SyncResponse, SyncStats
│       │   └── llm.py                  # Pydantic validation models for Groq JSON outputs
│       ├── services/
│       │   ├── __init__.py
│       │   ├── gmail_service.py        # OAuth flow, token refresh, Gmail query & message/attachment fetch
│       │   ├── parser_service.py       # BS4 HTML stripping, pypdf 2-page extraction, 6,000-char truncation
│       │   ├── groq_service.py         # Groq client wrapper, extraction prompt, delay email drafter
│       │   ├── clustering_service.py   # Cancellation matching, 48h/destination clustering, missing-leg detection
│       │   └── demo_service.py         # Deterministic Indian travel dataset seeder
│       └── routers/
│           ├── __init__.py
│           ├── auth.py                 # GET /auth/google/login, GET /auth/google/callback
│           ├── demo.py                 # POST /api/demo/seed
│           ├── sync.py                 # POST /api/sync
│           ├── trips.py                # GET /api/trips
│           └── bookings.py             # POST /api/bookings/{id}/draft-email
│
└── frontend/
    ├── .env.local.example              # NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
    ├── package.json                    # next, react, lucide-react, qrcode.react, tailwindcss
    ├── tsconfig.json
    ├── tailwind.config.ts
    ├── next.config.ts
    └── src/
        ├── app/
        │   ├── layout.tsx              # Root dark-mode layout, Inter/JetBrains Mono fonts
        │   ├── globals.css             # Tailwind directives + custom dark surface tokens
        │   ├── page.tsx                # `/` NextStep-inspired 3-step onboarding + Demo Mode CTA
        │   └── dashboard/
        │       └── page.tsx            # `/dashboard` Offline-first Trip Workspace
        ├── components/
        │   ├── onboarding/
        │   │   ├── OnboardingFlow.tsx  # 3-step visual walkthrough (Connect -> Cluster -> Gate Pass)
        │   │   └── AuthButtons.tsx     # Google OAuth trigger + Demo Mode bypass button
        │   ├── dashboard/
        │   │   ├── WorkspaceHeader.tsx # Sync button, online/offline badge, Demo indicator
        │   │   ├── TripCard.tsx        # Grouped trip card (UPCOMING | ACTIVE | PAST)
        │   │   ├── MissingLegNudge.tsx # Contextual alert for missing return leg or hotel stay
        │   │   ├── BookingRow.tsx      # Mode icon, PNR copy, Maps link, Gate Pass & Email Draft triggers
        │   │   └── DraftEmailModal.tsx # Groq-generated Delay / Late-Check-in email preview & copy
        │   ├── gate-pass/
        │   │   └── GatePassModal.tsx   # High-contrast offline ticket modal with QRCodeSVG
        │   └── shared/
        │       └── OfflineBanner.tsx   # Zero-network status indicator
        ├── lib/
        │   ├── api.ts                  # Typed fetch client for FastAPI endpoints
        │   ├── offline-cache.ts        # localStorage read/write/hydration helpers
        │   ├── maps-links.ts           # Google Maps deep-link generator for boarding points & hotels
        │   └── whatsapp-share.ts       # Privacy-safe WhatsApp itinerary formatter (strips PNRs/amounts)
        └── types/
            └── trip.ts                 # Shared TypeScript interfaces matching FastAPI schemas
```

---

## 3. Database Schema (SQLite / SQLAlchemy Models)

All primary keys use `String(36)` UUIDv4 strings rather than auto-incrementing integers so records remain portable to PostgreSQL and safe for offline-client correlation. Timestamps use `DateTime(timezone=True)` stored in UTC ISO-8601.

### 3.1 Entity-Relationship Summary

```text
users (1) ──────< (N) trips (1) ──────< (N) bookings
  │                     │                     │
  │                     ├──< saved_spots [v2] │
  │                     └──< expenses    [v2] ┘ (optional booking_id FK)
```

### 3.2 Core v1 Tables

#### `users`
Stores authenticated Google users and Demo Mode profiles.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `String(36)` | `PRIMARY KEY` | UUIDv4 user identifier |
| `email` | `String(255)` | `UNIQUE, NOT NULL, INDEX` | User email (or `demo@tripplus.local`) |
| `name` | `String(255)` | `NULLABLE` | Display name |
| `is_demo` | `Boolean` | `NOT NULL, DEFAULT False` | `True` for seeded demo accounts |
| `access_token` | `Text` | `NULLABLE` | Google OAuth2 access token |
| `refresh_token` | `Text` | `NULLABLE` | Google OAuth2 refresh token |
| `token_expiry` | `DateTime(tz=True)` | `NULLABLE` | Access token expiration UTC timestamp |
| `last_synced_at` | `DateTime(tz=True)` | `NULLABLE` | Timestamp of last successful Gmail sync |
| `created_at` | `DateTime(tz=True)` | `NOT NULL` | Record creation time |
| `updated_at` | `DateTime(tz=True)` | `NOT NULL` | Record update time |

#### `trips`
Represents a clustered travel itinerary (one or more bookings grouped by date/destination window).

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `String(36)` | `PRIMARY KEY` | UUIDv4 trip identifier |
| `user_id` | `String(36)` | `FK -> users.id (CASCADE), NOT NULL` | Owner of the trip |
| `title` | `String(255)` | `NOT NULL` | Generated title, e.g., `"Goa Getaway"` |
| `destination_city` | `String(120)` | `NOT NULL` | Primary destination city |
| `start_date` | `DateTime(tz=True)` | `NOT NULL` | Earliest booking `departure_at` |
| `end_date` | `DateTime(tz=True)` | `NOT NULL` | Latest booking `arrival_at` (or `departure_at`) |
| `status` | `Enum` | `NOT NULL` | `UPCOMING \| ACTIVE \| PAST` |
| `missing_return_leg` | `Boolean` | `NOT NULL, DEFAULT False` | Flagged if outbound transit lacks return transit |
| `missing_stay` | `Boolean` | `NOT NULL, DEFAULT False` | Flagged if multi-day trip (>18h) lacks `HOTEL` |
| `created_at` | `DateTime(tz=True)` | `NOT NULL` | Record creation time |
| `updated_at` | `DateTime(tz=True)` | `NOT NULL` | Record update time |

**Indexes:**
- `ix_trips_user_status` on `(user_id, status)`
- `ix_trips_user_start_date` on `(user_id, start_date)`

#### `bookings`
Individual travel confirmations extracted from Gmail or seeded via Demo Mode.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `String(36)` | `PRIMARY KEY` | UUIDv4 booking identifier |
| `trip_id` | `String(36)` | `FK -> trips.id (SET NULL), NULLABLE` | Assigned cluster trip ID |
| `user_id` | `String(36)` | `FK -> users.id (CASCADE), NOT NULL` | Owner of the booking |
| `mode` | `Enum` | `NOT NULL` | `FLIGHT \| BUS \| TRAIN \| HOTEL` |
| `status` | `Enum` | `NOT NULL, DEFAULT 'CONFIRMED'` | `CONFIRMED \| CANCELLED \| DELAYED` |
| `operator` | `String(150)` | `NOT NULL` | e.g., `"IndiGo"`, `"FlixBus"`, `"IRCTC"`, `"Zostel"` |
| `pnr` | `String(64)` | `NULLABLE, INDEX` | PNR / Confirmation code |
| `booking_ref` | `String(100)` | `NULLABLE` | Secondary vendor reference ID |
| `origin` | `String(150)` | `NULLABLE` | Origin city/airport/station (null for `HOTEL`) |
| `destination` | `String(150)` | `NOT NULL` | Destination city or hotel city |
| `boarding_point` | `String(255)` | `NULLABLE` | Terminal, bus stand, station, or hotel address |
| `departure_at` | `DateTime(tz=True)` | `NOT NULL` | Departure or check-in ISO-8601 timestamp |
| `arrival_at` | `DateTime(tz=True)` | `NULLABLE` | Arrival or check-out ISO-8601 timestamp |
| `seat_or_room` | `String(100)` | `NULLABLE` | e.g., `"14A"`, `"B2-42"`, `"Deluxe Double"` |
| `gate_or_platform` | `String(100)` | `NULLABLE` | e.g., `"T3 · Gate 22"`, `"Platform 4"` |
| `amount` | `Float` | `NULLABLE` | Total fare/tariff amount |
| `currency` | `String(10)` | `NOT NULL, DEFAULT 'INR'` | ISO currency code |
| `qr_payload` | `Text` | `NOT NULL` | Deterministic string encoded into `QRCodeSVG` |
| `source_email_id` | `String(128)` | `NULLABLE` | Gmail `message.id` for idempotency |
| `created_at` | `DateTime(tz=True)` | `NOT NULL` | Record creation time |
| `updated_at` | `DateTime(tz=True)` | `NOT NULL` | Record update time |

**Indexes & Constraints:**
- `uq_bookings_user_source_email` unique constraint on `(user_id, source_email_id)` (prevents re-parsing the same email)
- `ix_bookings_user_pnr` on `(user_id, pnr)` (fast cancellation matching)
- `ix_bookings_trip_departure` on `(trip_id, departure_at)`

---

### 3.3 Future-Ready v2 Schema Stubs

#### `saved_spots` *(v2 Social Inspiration & Voting)*
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `String(36)` | `PRIMARY KEY` | UUIDv4 spot identifier |
| `trip_id` | `String(36)` | `FK -> trips.id (CASCADE), NOT NULL` | Target trip workspace |
| `added_by_user_id` | `String(36)` | `FK -> users.id, NOT NULL` | Collaborator who shared the link |
| `source_url` | `Text` | `NOT NULL` | YouTube Shorts or Instagram Reel URL |
| `platform` | `Enum` | `NOT NULL` | `INSTAGRAM \| YOUTUBE \| MANUAL` |
| `place_name` | `String(255)` | `NOT NULL` | Extracted cafe/spot/activity name |
| `category` | `Enum` | `NOT NULL` | `CAFE \| ADVENTURE \| SIGHTSEEING \| STAY` |
| `latitude` | `Float` | `NULLABLE` | Geocoded latitude |
| `longitude` | `Float` | `NULLABLE` | Geocoded longitude |
| `upvotes` | `Integer` | `NOT NULL, DEFAULT 1` | Group vote count |
| `is_locked` | `Boolean` | `NOT NULL, DEFAULT False` | Locked into final itinerary |
| `created_at` | `DateTime(tz=True)` | `NOT NULL` | Record creation time |

#### `expenses` *(v2 Auto-Split Ledger)*
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `String(36)` | `PRIMARY KEY` | UUIDv4 expense identifier |
| `trip_id` | `String(36)` | `FK -> trips.id (CASCADE), NOT NULL` | Associated trip |
| `booking_id` | `String(36)` | `FK -> bookings.id (SET NULL), NULLABLE` | Present if auto-seeded from a booking |
| `paid_by_user_id` | `String(36)` | `FK -> users.id, NOT NULL` | Payer |
| `title` | `String(255)` | `NOT NULL` | e.g., `"IndiGo 6E-214"`, `"Scooter Rental"` |
| `amount` | `Float` | `NOT NULL` | Expense total |
| `currency` | `String(10)` | `NOT NULL, DEFAULT 'INR'` | ISO currency code |
| `split_type` | `Enum` | `NOT NULL, DEFAULT 'EQUAL'` | `EQUAL \| EXACT \| PERCENT` |
| `participants_json` | `Text` | `NOT NULL` | JSON array of `{user_id, share_amount}` |
| `created_at` | `DateTime(tz=True)` | `NOT NULL` | Record creation time |

---

## 4. Groq LLM Pipeline & JSON Schemas

### 4.1 Gmail Search Query Filter
To minimize API quota and avoid irrelevant marketing/OTP noise, `gmail_service.py` executes `users.messages.list` with:

```text
newer_than:180d
subject:(booking OR ticket OR PNR OR itinerary OR "boarding pass" OR confirmation OR reservation OR flight OR bus OR train OR hotel OR check-in)
-category:promotions
-category:social
-subject:(OTP OR "verification code" OR password OR Zomato OR Swiggy OR Blinkit OR Zepto OR Instamart OR Uber OR Ola OR Rapido OR "order delivered" OR invoice)
```

- **Max results per sync:** `30` messages (ordered newest first).
- **Idempotency check:** Before fetching full MIME payloads or calling Groq, filter out any `message.id` already present in `bookings.source_email_id` for that `user_id`.

### 4.2 Token-Optimization & Sanitization Rules
1. **PDF Attachment Priority (`pypdf`):**
   - If the email has `application/pdf` attachments, decode bytes and extract text from **at most the first 2 pages** (`reader.pages[:2]`). Ticket summaries, PNRs, and timings almost always live on pages 1–2; terms & conditions live on pages 3+.
2. **HTML Sanitization (`beautifulsoup4`):**
   - Prefer `text/plain` MIME part if substantial (>150 chars); otherwise parse `text/html`.
   - Remove `<script>`, `<style>`, `<head>`, `<img>`, `<svg>`, and hidden tracking elements (`display:none`).
   - Extract visible text with `separator=" "` and collapse consecutive whitespace/newlines.
3. **Hard 6,000-Character Truncation:**
   - Construct the LLM input envelope:
     ```text
     SUBJECT: {subject}
     FROM: {sender}
     DATE: {email_date}
     BODY:
     {sanitized_body}
     PDF_TEXT:
     {first_2_pages_pdf_text}
     ```
   - Truncate the combined payload to **6,000 characters** (~1,400–1,600 tokens), keeping well within Groq free/tier rate limits while preserving header metadata and core ticket fields.

### 4.3 Groq Extraction Configuration & System Prompt
- **Model:** `llama-3.3-70b-versatile`
- **Temperature:** `0.1` (deterministic structured extraction)
- **Response Format:** `response_format={"type": "json_object"}`

#### System Prompt (Booking Extractor)
```text
You are Trip+ Extraction Engine. Your job is to extract structured travel booking or cancellation data from an email and/or its PDF ticket text.

Rules:
1. Return ONLY a valid JSON object matching the exact schema below.
2. If the email is NOT a confirmed/delayed/cancelled Flight, Bus, Train, or Hotel booking (e.g., it is a promotional newsletter, cab receipt, food delivery, or OTP), set "is_travel_booking": false and leave other fields null.
3. Use ISO-8601 format with timezone offset (e.g., "2026-12-10T06:30:00+05:30") for departure_at and arrival_at. Default to +05:30 (IST) if Indian locations are detected without an explicit timezone.
4. For HOTEL bookings, set "origin": null, "departure_at" to check-in timestamp, and "arrival_at" to check-out timestamp.
5. If the email is a cancellation notice, set "status": "CANCELLED" and "is_cancellation": true, and extract the PNR/operator so it can be matched to the original booking.
6. Construct "qr_payload" as a compact pipe-delimited string if no raw barcode string is present: "TRIP+|{mode}|{pnr}|{operator}|{departure_at}".

Schema:
{
  "is_travel_booking": boolean,
  "is_cancellation": boolean,
  "mode": "FLIGHT" | "BUS" | "TRAIN" | "HOTEL" | null,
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
  "qr_payload": string | null
}
```

### 4.4 Cancellation-Matching Logic
When Groq returns `is_travel_booking: true` and (`is_cancellation: true` OR `status == "CANCELLED"`):
1. **Primary Match (PNR):** Query `bookings` where `user_id == current_user.id` AND `UPPER(pnr) == UPPER(extracted.pnr)` (when `pnr` is non-null).
2. **Fallback Match (Composite):** If `pnr` is null or unmatched, query `bookings` where `user_id == current_user.id`, `mode == extracted.mode`, `LOWER(operator)` matches, and `DATE(departure_at) == DATE(extracted.departure_at)`.
3. **Mutation:** Update the matched booking's `status = "CANCELLED"` (and update `updated_at`). Do not create a duplicate active leg. If no prior booking exists, store the cancelled record with `status = "CANCELLED"` so it does not trigger false missing-leg nudges.

### 4.5 Trip-Clustering Algorithm (Date & Destination Windowing)
Runs deterministically in `clustering_service.py` after each sync or demo seed:
1. **Filter Active Legs:** Select all user bookings with `status != "CANCELLED"`, sorted ascending by `departure_at`.
2. **Windowing Rule:** Iterate through sorted bookings and assign to the current open cluster if **either**:
   - **Time Proximity:** `booking.departure_at - cluster.end_date <= timedelta(hours=48)`
   - **Geographic Continuity:** `booking.origin` or `booking.destination` matches `cluster.destination_city` (case-insensitive) AND `booking.departure_at - cluster.end_date <= timedelta(days=7)` (handles week-long stays where outbound and return flights are 5 days apart).
   - Otherwise, close the current cluster and start a new one.
3. **Metadata Derivation:**
   - `destination_city`: Most frequent non-origin destination across the cluster's `HOTEL` or outbound transit bookings.
   - `title`: `"{destination_city} Trip"` (or `"{origin} → {destination_city}"` for single-leg trips).
   - `status`: Compare UTC `now()` against `[start_date, end_date]`: `UPCOMING` (`now < start_date`), `ACTIVE` (`start_date <= now <= end_date`), `PAST` (`now > end_date`).
4. **Missing-Leg Detection:**
   - `missing_stay = True` if `(end_date - start_date) > timedelta(hours=18)` AND no booking in the cluster has `mode == "HOTEL"`.
   - `missing_return_leg = True` if the cluster has an outbound transit (`FLIGHT | BUS | TRAIN`) from `origin_A -> dest_B`, and no subsequent transit booking returns to `origin_A`.

### 4.6 Groq Delay / Late-Check-in Email Drafter
Triggered on-demand via `POST /api/bookings/{id}/draft-email` using `llama-3.3-70b-versatile` in JSON mode.

#### System Prompt (Email Drafter)
```text
You are Trip+ Concierge. Draft a concise, polite, ready-to-send email to a hotel front desk or transport operator based on the booking details and scenario provided.

Return ONLY valid JSON:
{
  "subject": "string (include PNR/booking_ref and guest/passenger context)",
  "body": "string (clear, polite, under 120 words, with placeholders like [Your Name] only if missing)",
  "recipient_hint": "string (e.g., 'Hotel Front Desk' or 'Operator Support')"
}
```

---

## 5. REST API Contract

**Base URL (Local Dev):** `http://localhost:8000`  
**Auth Mechanism:** Lightweight signed session cookie (`trip_plus_uid`) set on `/auth/google/callback` and `/api/demo/seed` (with `X-User-Id` header fallback for local API testing).

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Health check & DB connectivity probe |
| `GET` | `/auth/google/login` | Returns Google OAuth2 consent URL (`gmail.readonly`) |
| `GET` | `/auth/google/callback` | Exchanges auth code for tokens, upserts `User`, redirects to `/dashboard` |
| `POST` | `/api/demo/seed` | Seeds realistic Indian travel data (Delhi–Dehradun FlixBus + Hotel, Delhi–Goa Flight + Stay) |
| `POST` | `/api/sync` | Fetches Gmail messages, runs BS4/PDF + Groq pipeline, re-clusters trips |
| `GET` | `/api/trips` | Returns clustered trips with nested bookings and missing-leg flags |
| `POST` | `/api/bookings/{id}/draft-email` | Generates a Delay or Late-Check-in email draft via Groq |

### 5.1 Endpoint Specifications

#### `GET /auth/google/login`
- **Response (`200 OK`):**
  ```json
  {
    "auth_url": "https://accounts.google.com/o/oauth2/v2/auth?client_id=...&scope=https://www.googleapis.com/auth/gmail.readonly..."
  }
  ```

#### `GET /auth/google/callback?code={auth_code}&state={state}`
- **Action:** Exchanges `code` for `access_token` + `refresh_token`, fetches user email via Google UserInfo, upserts `users` row, sets HTTP-only `trip_plus_uid` cookie.
- **Response (`302 Found`):** Redirects to `${FRONTEND_URL}/dashboard?synced=pending`.

#### `POST /api/demo/seed`
- **Request Body (optional):**
  ```json
  { "reset_existing": true }
  ```
- **Action:** Creates/resets `demo@tripplus.local`, seeds 2 clustered trips (1: Delhi → Dehradun FlixBus + Hotel; 2: Delhi → Goa IndiGo Flight + Stay, plus 1 cancelled leg or missing-return-leg example), sets `trip_plus_uid` cookie.
- **Response (`200 OK`):**
  ```json
  {
    "user_id": "d8f1a2b3-...",
    "email": "demo@tripplus.local",
    "trips_created": 2,
    "bookings_created": 4
  }
  ```

#### `POST /api/sync`
- **Headers/Auth:** Requires `trip_plus_uid` cookie or `X-User-Id`.
- **Response (`200 OK`):**
  ```json
  {
    "status": "completed",
    "emails_scanned": 18,
    "new_bookings_extracted": 3,
    "cancellations_matched": 1,
    "trips_clustered": 2,
    "last_synced_at": "2026-11-28T10:05:00Z"
  }
  ```
- **Error (`401 Unauthorized`):** Missing/expired OAuth token (prompts frontend to re-authenticate).

#### `GET /api/trips?status=UPCOMING&include_cancelled=false`
- **Query Params:**
  - `status` (optional): `UPCOMING | ACTIVE | PAST`
  - `include_cancelled` (optional, default `false`): `boolean`
- **Response (`200 OK`):**
  ```json
  {
    "user": {
      "id": "d8f1a2b3-...",
      "email": "demo@tripplus.local",
      "is_demo": true,
      "last_synced_at": "2026-11-28T10:05:00Z"
    },
    "trips": [
      {
        "id": "t1-...",
        "title": "Dehradun Weekend",
        "destination_city": "Dehradun",
        "start_date": "2026-12-05T22:30:00+05:30",
        "end_date": "2026-12-07T11:00:00+05:30",
        "status": "UPCOMING",
        "missing_return_leg": true,
        "missing_stay": false,
        "bookings": [
          {
            "id": "b1-...",
            "mode": "BUS",
            "status": "CONFIRMED",
            "operator": "FlixBus India",
            "pnr": "FLX992841",
            "origin": "New Delhi",
            "destination": "Dehradun",
            "boarding_point": "ISBT Kashmere Gate, Bay 12",
            "departure_at": "2026-12-05T22:30:00+05:30",
            "arrival_at": "2026-12-06T05:15:00+05:30",
            "seat_or_room": "14A (Lower)",
            "gate_or_platform": "Bay 12",
            "amount": 799.0,
            "currency": "INR",
            "qr_payload": "TRIP+|BUS|FLX992841|FlixBus India|2026-12-05T22:30:00+05:30"
          }
        ]
      }
    ]
  }
  ```

#### `POST /api/bookings/{id}/draft-email`
- **Request Body:**
  ```json
  {
    "scenario": "LATE_CHECKIN",
    "delay_minutes": 90,
    "custom_note": "Flight from Delhi is delayed due to fog."
  }
  ```
- **Response (`200 OK`):**
  ```json
  {
    "booking_id": "b2-...",
    "subject": "Late Check-in Request — Booking Ref ZST4412 (Dec 6)",
    "body": "Dear Front Desk Team,\n\nI am writing regarding my confirmed reservation (Ref: ZST4412) for Dec 6...",
    "recipient_hint": "Hotel Front Desk"
  }
  ```

---

## 6. Frontend UX & Offline Gate Pass Strategy

### 6.1 Component Hierarchy & UX Design

1. **`/` (Landing & Onboarding — NextStep-Inspired Dark Mode)**
   - **Theme:** Deep obsidian background (`#09090B`), elevated zinc cards (`#111114`), crisp `1px` borders (`#27272A`), electric emerald/cyan accents for active states.
   - **3-Step Visual Onboarding:**
     1. *Connect Gmail (`gmail.readonly`)* — Zero manual forwarding or data entry.
     2. *AI Clusters Your Trips* — Groq extracts PNRs, cancels old legs, and groups itineraries.
     3. *Offline Gate Pass* — Instant QR + PNR access in underground metros or airports.
   - **Dual Primary CTAs:** `"Connect Google Account"` and `"Try Demo Mode (No Login)"` (calls `POST /api/demo/seed` and navigates to `/dashboard`).

2. **`/dashboard` (Trip Workspace)**
   - **WorkspaceHeader:** Displays active user/demo badge, `"Sync Gmail"` button (disabled when offline), `"Last synced X mins ago"`, and live Network Status Pill (`Online` / `Offline Mode — Cached Passes Ready`).
   - **TripCard (Grouped by `ACTIVE` -> `UPCOMING` -> `PAST`):**
     - Header with Trip Title, date range, status badge, and **"Share on WhatsApp"** button.
     - **Privacy-Safe WhatsApp Sharing (`whatsapp-share.ts`):** Formats a clean text summary (`https://wa.me/?text=...`) containing *only* destination, dates, operator, and rough arrival/departure times—explicitly **stripping PNRs, booking references, seat numbers, and ticket prices**.
     - **MissingLegNudge:** Renders an amber action banner when `missing_return_leg` (`"No return ticket detected to New Delhi"`) or `missing_stay` (`"Multi-day trip with no hotel booking found"`) is `true`.
   - **BookingRow:**
     - Mode icon (`Plane`, `Bus`, `Train`, `Building2` from `lucide-react`).
     - Copyable PNR pill, departure/arrival timeline, and boarding point.
     - Quick Actions: **"Gate Pass"** (opens modal), **"Directions"** (Google Maps deep link: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(boarding_point + ' ' + destination)}`), and **"Draft Delay Email"** (opens `DraftEmailModal`).

3. **`GatePassModal.tsx` (High-Contrast Offline Ticket)**
   - Designed for reliable barcode/QR scanning in low-light or bright-sunlight conditions:
   - Renders a **high-contrast white ticket card (`#FFFFFF` background, `#09090B` text)** inside a dark backdrop.
   - Renders `QRCodeSVG` (`qrcode.react`) from `booking.qr_payload` at `192x192px` with high error-correction (`level="M"`).
   - Displays oversized monospace **PNR**, **Boarding Point**, **Gate / Platform / Seat / Room**, and **Departure Time** with zero network dependency.

### 6.2 `localStorage` Offline Sync Strategy
To guarantee Gate Passes render in `<50ms` with zero network at airports, train stations, or mountain bus stands:

- **Storage Keys:**
  - `trip_plus_trips_v1`: Serialized JSON array of `Trip[]` (including nested `bookings` and `qr_payload`).
  - `trip_plus_meta_v1`: `{ userEmail, isDemo, lastSyncedAt, cachedAt }`.
- **Cache-First Hydration Flow:**
  1. On `/dashboard` mount, `offline-cache.ts` **immediately** reads `trip_plus_trips_v1` from `localStorage` and hydrates React state—even before any network request completes.
  2. If `navigator.onLine === true`, the frontend issues a background `GET /api/trips` request. On `200 OK`, it updates state and overwrites `trip_plus_trips_v1`.
  3. If `navigator.onLine === false` or `fetch` throws a network error, the UI silently stays on the cached `localStorage` data and displays `OfflineBanner` (`"Offline — Showing cached Gate Passes"`).

---

## 7. Phased Implementation Roadmap

### Milestone 1: v1 Core — Gmail Sync, Clustering & Offline Gate Pass
1. **Backend Foundation:**
   - Initialize FastAPI project, SQLAlchemy 2.0 async engine (`aiosqlite`), and core models (`users`, `trips`, `bookings`).
   - Implement `demo_service.py` + `POST /api/demo/seed` with realistic Indian travel fixtures (Delhi–Dehradun FlixBus + Hotel, Delhi–Goa IndiGo Flight + Stay).
2. **Gmail & Groq Pipeline:**
   - Implement Google OAuth2 flow (`/auth/google/login`, `/auth/google/callback`) with `gmail.readonly`.
   - Implement `parser_service.py` (BS4 HTML stripping, `pypdf` 2-page extraction, 6,000-char cap).
   - Implement `groq_service.py` (`llama-3.3-70b-versatile` JSON extraction + Delay/Late-Check-in Email Drafter).
   - Implement `clustering_service.py` (PNR cancellation matching, 48h/city windowing, missing-leg detection).
3. **Frontend & Offline Gate Pass:**
   - Scaffold Next.js App Router + Tailwind dark-mode design system.
   - Build `/` onboarding page with Google OAuth & Demo Mode CTA.
   - Build `/dashboard` with `localStorage` cache-first hydration, `TripCard`, `MissingLegNudge`, `GatePassModal` (`QRCodeSVG`), Google Maps deep links, `DraftEmailModal`, and privacy-safe WhatsApp share.
4. **Verification:**
   - Test Demo Mode end-to-end with network throttled/disabled in DevTools (`Offline`) to verify instant Gate Pass rendering.

---

### Milestone 2: v2 Social — Reels/Shorts Link Extractor, Group Voting & Auto-Split Ledger
1. **Social Link Ingestion (`saved_spots`):**
   - Add `POST /api/trips/{id}/spots` accepting YouTube Shorts or Instagram Reels URLs.
   - Extract video metadata/captions and run Groq to identify place name, category (`CAFE | ADVENTURE | SIGHTSEEING`), and city.
2. **Group Consensus & Contextual Discovery:**
   - Add shareable trip invite links, collaborator upvoting (`POST /api/spots/{id}/vote`), and itinerary locking (`is_locked`).
   - Anchor nearby cafe/adventure suggestions to the confirmed `HOTEL` booking's `boarding_point` coordinates.
3. **Auto-Split Expense Ledger (`expenses`):**
   - Auto-seed `expenses` rows whenever a `CONFIRMED` booking has `amount > 0`.
   - Add manual on-trip expense entry, equal/exact split calculation, and a simplified "Who owes whom" settlement view.

# Trip+

**Trip+** is an AI-powered group trip workspace and offline Gate Pass organizer built with Next.js, FastAPI, SQLite/SQLAlchemy, Groq, and Google Gemini.

## Key Features

- **AI Trip Planner (`POST /api/trips/plan`)**: Generates day-by-day itineraries with budget tiers (`Value`, `Balanced`, `Luxury`), undated or dated schedules, and a **Review & Pick Stops** drawer (`POST /api/trips/{trip_id}/schedule/batch`) before committing activities.
- **4-Section In-Card Trip Workspace**:
  - **Trip Plan**: Day-by-day timeline with smart `✓ Ticket found · See in Bookings →` links when bookings match planned legs.
  - **Bookings**: Flights, buses, trains, stays, and event passes with scannable offline QR Gate Passes, 1-click PNR copy, and Google Maps links.
  - **Docs**: International e-Visas, Travel Insurance policies, and **Group Members' Identity Cards** (`POST /api/trips/{trip_id}/members/{member_id}/id-doc`).
  - **Split Ledger**: Group expense tracking, Vision bill scanning (`POST /api/trips/{trip_id}/expenses/scan`), and net settlement calculations.
- **Group Chat with `@trip+` & YouTube Spot Extractor**:
  - Add/edit/remove schedule items, request suggestions, or log expenses (`@trip+ add $400 for hotel booking`) with instant Split Ledger updates.
  - Paste any **YouTube Video or Shorts** link (`youtube.com/watch?v=...`, `youtu.be/...`, `youtube.com/shorts/...`) to extract places, check destination relevance, and add selected stops directly to any Day & Time Slot.
- **Gmail Sync & Ticket PDF Ingestion**: Extracts travel confirmations from Gmail (`POST /api/sync`) or uploaded PDF/text emails (`POST /api/ingest`).
- **Offline Cache & Demo Mode**: One-click seeded demo workspace (`POST /api/demo/seed`) and local offline caching for travel days.

## Tech Stack

- **Frontend**: Next.js 15 (App Router), React, TypeScript, Tailwind CSS, `lucide-react`, `qrcode.react`
- **Backend**: FastAPI, SQLAlchemy (AsyncIO + `aiosqlite`), Pydantic v2
- **AI**:
  - Groq (`openai/gpt-oss-120b`, `qwen/qwen3.8-27b`) for trip planning, `@trip+` chat commands, booking extraction, and Vision bill OCR
  - Google Gemini (`google-genai` with `gemini-3.8-flash` / `gemini-3.5-flash-lite`) for YouTube video & Shorts extraction

## Project Structure

```text
trip-plus/
├── backend/
│   ├── app/
│   │   ├── models/        # SQLAlchemy ORM models
│   │   ├── routers/       # FastAPI endpoints (trips, chat, expenses, members, sync, ingest, auth, demo)
│   │   ├── schemas/       # Pydantic request/response schemas
│   │   └── services/      # Groq, Gemini YouTube extractor, Gmail, PDF parser, clustering, demo seed
│   ├── tests/
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── app/           # Landing, /dashboard, /join/[inviteCode]
│   │   ├── components/    # Workspace, modals, Gate Passes, Docs & Bookings, Group Chat, Expenses
│   │   ├── lib/           # API client, offline cache, WhatsApp share, Google Maps links
│   │   └── types/         # TypeScript interfaces
│   ├── package.json
│   └── .env.local.example
└── architecture.md
```

## Local Setup

### 1. Backend (`/backend`)

```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
```

Fill in `backend/.env` with your keys (`GROQ_API_KEY`, `GEMINI_API_KEY`, and optionally Google OAuth credentials for Gmail Sync), then start the API server:

```bash
uvicorn app.main:app --app-dir backend --reload --port 8000
```

### 2. Frontend (`/frontend`)

```bash
cd frontend
npm install
cp .env.local.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Verification Commands

- **Backend tests**: `pytest backend/tests -v`
- **Frontend type-check**: `npx tsc --noEmit` (inside `frontend/`)

"""FastAPI application entrypoint for Trip+."""

from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import init_db
from app.routers import auth, bookings, chat, demo, expenses, ingest, members, sync, trips

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Initialize SQLite/SQLAlchemy tables on startup."""
    await init_db()
    yield


app = FastAPI(
    title="Trip+ API",
    version="0.1.0",
    description="Zero-input travel organizer and offline Gate Pass backend.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        settings.frontend_url.rstrip("/"),
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(demo.router)
app.include_router(ingest.router)
app.include_router(sync.router)
app.include_router(trips.router)
app.include_router(members.router)
app.include_router(chat.router)
app.include_router(expenses.router)
app.include_router(bookings.router)


@app.get("/health", tags=["health"])
async def health_check() -> dict[str, str]:
    """Liveness check endpoint."""
    return {"status": "ok", "service": "trip-plus-api"}

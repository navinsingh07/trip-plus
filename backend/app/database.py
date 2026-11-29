"""Async SQLAlchemy engine, session factory, and declarative base."""

from collections.abc import AsyncGenerator
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.config import get_settings

settings = get_settings()

engine = create_async_engine(
    settings.database_url,
    echo=False,
    future=True,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    """Base class for all SQLAlchemy ORM models."""


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency yielding an async database session."""
    async with AsyncSessionLocal() as session:
        yield session


async def init_db() -> None:
    """Create all database tables on startup and apply lightweight v2 SQLite migrations."""
    from sqlalchemy import text
    from app.models import (  # noqa: F401
        booking,
        chat_message,
        expense,
        saved_spot,
        schedule_item,
        trip,
        trip_member,
        user,
    )

    async with engine.begin() as conn:
        # Check if old v1 stub expenses table exists without merchant_or_title
        res = await conn.execute(text("PRAGMA table_info(expenses)"))
        exp_cols = {row[1] for row in res.fetchall()}
        if exp_cols and "merchant_or_title" not in exp_cols:
            await conn.execute(text("DROP TABLE expenses"))

        # Check if trips table exists without v2/planner columns or with NOT NULL start_date
        res_trips = await conn.execute(text("PRAGMA table_info(trips)"))
        trip_info = res_trips.fetchall()
        trip_cols = {row[1]: row for row in trip_info}
        if trip_cols:
            for col_name, col_ddl in [
                ("invite_code", "VARCHAR(16) DEFAULT ''"),
                ("origin_city", "VARCHAR(120)"),
                ("is_international", "BOOLEAN DEFAULT 0"),
                ("duration_days", "INTEGER DEFAULT 1"),
                ("travel_vibe", "VARCHAR(160)"),
                ("budget_tier", "VARCHAR(24) DEFAULT 'BALANCED'"),
                ("estimated_budget_per_person", "VARCHAR(80)"),
                ("checklist_json", "TEXT DEFAULT '[]'"),
                ("draft_suggestions_json", "TEXT DEFAULT '[]'"),
            ]:
                if col_name not in trip_cols:
                    await conn.execute(text(f"ALTER TABLE trips ADD COLUMN {col_name} {col_ddl}"))

        res_members = await conn.execute(text("PRAGMA table_info(trip_members)"))
        member_cols = {row[1] for row in res_members.fetchall()}
        if member_cols:
            for col_name, col_ddl in [
                ("id_doc_name", "VARCHAR(180)"),
                ("id_doc_type", "VARCHAR(64)"),
                ("id_doc_url", "TEXT"),
            ]:
                if col_name not in member_cols:
                    await conn.execute(text(f"ALTER TABLE trip_members ADD COLUMN {col_name} {col_ddl}"))

            # If start_date still has NOT NULL (row[3] == 1), rebuild trips table cleanly so undated trips work
            if trip_cols.get("start_date") and trip_cols["start_date"][3] == 1:
                await conn.execute(text("PRAGMA foreign_keys=OFF"))
                await conn.execute(text("""
                    CREATE TABLE trips_new (
                        id VARCHAR(36) PRIMARY KEY,
                        user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                        title VARCHAR(255) NOT NULL,
                        origin_city VARCHAR(120),
                        destination_city VARCHAR(120) NOT NULL,
                        is_international BOOLEAN NOT NULL DEFAULT 0,
                        start_date DATETIME,
                        end_date DATETIME,
                        duration_days INTEGER NOT NULL DEFAULT 1,
                        travel_vibe VARCHAR(160),
                        budget_tier VARCHAR(24) NOT NULL DEFAULT 'BALANCED',
                        estimated_budget_per_person VARCHAR(80),
                        status VARCHAR(13) NOT NULL DEFAULT 'UPCOMING',
                        missing_return_leg BOOLEAN NOT NULL DEFAULT 0,
                        missing_stay BOOLEAN NOT NULL DEFAULT 0,
                        invite_code VARCHAR(16) NOT NULL DEFAULT '',
                        created_at DATETIME NOT NULL,
                        updated_at DATETIME NOT NULL
                    )
                """))
                await conn.execute(text("""
                    INSERT INTO trips_new (
                        id, user_id, title, origin_city, destination_city, is_international,
                        start_date, end_date, duration_days, travel_vibe, budget_tier,
                        estimated_budget_per_person, status, missing_return_leg, missing_stay,
                        invite_code, created_at, updated_at
                    )
                    SELECT
                        id, user_id, title, origin_city, destination_city, COALESCE(is_international, 0),
                        start_date, end_date, COALESCE(duration_days, 1), travel_vibe,
                        COALESCE(budget_tier, 'BALANCED'), estimated_budget_per_person, status,
                        missing_return_leg, missing_stay, COALESCE(invite_code, ''), created_at, updated_at
                    FROM trips
                """))
                await conn.execute(text("DROP TABLE trips"))
                await conn.execute(text("ALTER TABLE trips_new RENAME TO trips"))
                await conn.execute(text("PRAGMA foreign_keys=ON"))

        # Check if schedule_items table exists without planner columns
        res_sched = await conn.execute(text("PRAGMA table_info(schedule_items)"))
        sched_cols = {row[1] for row in res_sched.fetchall()}
        if sched_cols:
            for col_name, col_ddl in [
                ("day_number", "INTEGER DEFAULT 1"),
                ("calendar_date", "VARCHAR(16)"),
                ("time_slot", "VARCHAR(24) DEFAULT 'MORNING'"),
                ("exact_time", "VARCHAR(32)"),
                ("city_or_area", "VARCHAR(150)"),
                ("source", "VARCHAR(32) DEFAULT 'CHAT_AGENT'"),
                ("linked_booking_id", "VARCHAR(36)"),
            ]:
                if col_name not in sched_cols:
                    await conn.execute(text(f"ALTER TABLE schedule_items ADD COLUMN {col_name} {col_ddl}"))

        # Check if bookings table exists without emergency_helpline
        res_book = await conn.execute(text("PRAGMA table_info(bookings)"))
        book_cols = {row[1] for row in res_book.fetchall()}
        if book_cols and "emergency_helpline" not in book_cols:
            await conn.execute(text("ALTER TABLE bookings ADD COLUMN emergency_helpline VARCHAR(120)"))

        await conn.run_sync(Base.metadata.create_all)

        # Clean up any misclassified expense items previously inserted into schedule_items
        await conn.execute(text("DELETE FROM schedule_items WHERE LOWER(title) LIKE '%expense%'"))

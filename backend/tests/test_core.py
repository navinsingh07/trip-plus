"""Core unit and API tests for Trip+ backend."""

import os
import pytest
from httpx import ASGITransport, AsyncClient

os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///./test_trip_plus.db")

from app.database import Base, engine
from app.main import app
from app.services.parser_service import build_llm_envelope, strip_html_to_text


def test_strip_html_and_truncation() -> None:
    html = (
        "<html><head><style>.x{color:red}</style></head>"
        "<body><script>alert(1)</script><p>IndiGo PNR: ABC123</p>"
        "<div style='display:none'>hidden tracker</div></body></html>"
    )
    cleaned = strip_html_to_text(html)
    assert "IndiGo PNR: ABC123" in cleaned
    assert "alert(1)" not in cleaned
    assert "hidden tracker" not in cleaned

    huge = "A" * 8000
    envelope = build_llm_envelope(
        subject="Ticket",
        sender="noreply@goindigo.in",
        email_date="2026-11-28",
        plain_body=huge,
        html_body="",
        pdf_texts=[],
    )
    assert len(envelope) <= 6000


@pytest.mark.asyncio
async def test_demo_seed_trips_and_draft_email() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        health = await client.get("/health")
        assert health.status_code == 200
        assert health.json()["status"] == "ok"

        seed_res = await client.post("/api/demo/seed", json={"reset_existing": True})
        assert seed_res.status_code == 200
        seed_data = seed_res.json()
        assert seed_data["trips_created"] == 3
        assert seed_data["bookings_created"] == 6

        trips_res = await client.get("/api/trips")
        assert trips_res.status_code == 200
        trips = trips_res.json()["trips"]
        assert len(trips) == 3

        dehradun_trip = next(t for t in trips if t["destination_city"] == "Dehradun")
        assert dehradun_trip["missing_return_leg"] is True
        assert dehradun_trip["missing_stay"] is False

        goa_trip = next(t for t in trips if t["destination_city"] == "Goa")
        assert goa_trip["missing_return_leg"] is False
        assert goa_trip["missing_stay"] is False

        booking_id = dehradun_trip["bookings"][0]["id"]
        draft_res = await client.post(
            f"/api/bookings/{booking_id}/draft-email",
            json={"scenario": "DELAYED_ARRIVAL", "delay_minutes": 45},
        )
        assert draft_res.status_code == 200
        assert "FLX992841" in draft_res.json()["subject"]

        # v2: Check seeded members, auto-seeded expenses, balances, and invite join
        assert len(dehradun_trip["members"]) == 3
        exp_res = await client.get(f"/api/trips/{dehradun_trip['id']}/expenses")
        assert exp_res.status_code == 200
        assert len(exp_res.json()) == 2

        bal_res = await client.get(f"/api/trips/{dehradun_trip['id']}/balances")
        assert bal_res.status_code == 200
        bal_data = bal_res.json()
        assert bal_data["total_trip_spend"] > 0
        assert len(bal_data["settlements"]) == 2

        join_res = await client.post(
            f"/api/join/{dehradun_trip['invite_code']}",
            json={"name": "Neha"},
        )
        assert join_res.status_code == 200
        assert join_res.json()["member"]["name"] == "Neha"

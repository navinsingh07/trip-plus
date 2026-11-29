"""Group chat and @trip+ AI agent command endpoints."""

import json
import re
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.chat_message import ChatMessage, ChatSenderType
from app.models.schedule_item import ScheduleItem, ScheduleItemType
from app.models.trip import Trip
from app.models.user import User
from app.routers.deps import get_current_user
from app.routers.expenses import (
    create_expense_from_bill_image,
    create_expense_record,
    get_trip_balances,
    list_expenses,
)
from app.schemas.trip import (
    BalancesResponse,
    ChatMessageResponse,
    ExpenseResponse,
    ScheduleItemResponse,
)
from app.services.groq_service import parse_trip_agent_command
from app.services.youtube_extractor import extract_spots_from_youtube, extract_youtube_url

router = APIRouter(prefix="/api/trips/{trip_id}", tags=["chat"])

SLOT_TIME_MAP = {
    "MORNING": "09:00:00",
    "AFTERNOON": "14:00:00",
    "EVENING": "18:00:00",
    "NIGHT": "21:00:00",
}


class SendChatRequest(BaseModel):
    sender_name: str = "You"
    content: str
    image_data_url: str | None = None


class SendChatResponse(BaseModel):
    user_message: ChatMessageResponse
    agent_message: ChatMessageResponse | None = None
    expenses: list[ExpenseResponse] | None = None
    balances: BalancesResponse | None = None


@router.get("/chat", response_model=list[ChatMessageResponse])
async def list_chat_messages(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ChatMessageResponse]:
    """List chronological chat messages for a trip."""
    trip = (
        await db.execute(select(Trip).where(Trip.id == trip_id, Trip.user_id == user.id))
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")

    msgs = (
        await db.execute(
            select(ChatMessage)
            .where(ChatMessage.trip_id == trip_id)
            .order_by(ChatMessage.created_at.asc())
        )
    ).scalars().all()
    return [ChatMessageResponse.model_validate(m) for m in msgs]


@router.post("/chat", response_model=SendChatResponse)
async def post_chat_message(
    trip_id: str,
    payload: SendChatRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SendChatResponse:
    """Save a user message and trigger @trip+ (Vision Bill OCR or Schedule Parser)."""
    trip = (
        await db.execute(select(Trip).where(Trip.id == trip_id, Trip.user_id == user.id))
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")

    user_msg = ChatMessage(
        trip_id=trip_id,
        sender_name=payload.sender_name.strip() or "You",
        sender_type=ChatSenderType.USER,
        content=payload.content.strip() or (
            "Uploaded a bill for @trip+" if payload.image_data_url else ""
        ),
        attachment_url=payload.image_data_url,
    )
    db.add(user_msg)
    await db.flush()

    agent_msg: ChatMessage | None = None
    expense_updated = False
    yt_info = extract_youtube_url(payload.content)
    mentions_agent = "@trip+" in payload.content.lower()

    # Case 0: YouTube Video / Shorts URL detected (works with or without @trip+)
    if yt_info is not None:
        yt_url, _, is_short = yt_info
        try:
            yt_res = await extract_spots_from_youtube(
                youtube_url=yt_url,
                is_short=is_short,
                destination_city=trip.destination_city,
                duration_days=trip.duration_days or 1,
                budget_tier=trip.budget_tier or "BALANCED",
            )
            card_payload = {
                "type": "YOUTUBE_EXTRACTION",
                "source_type": yt_res.source_type,
                "video_title": yt_res.video_title,
                "video_location": yt_res.video_location,
                "is_relevant_to_trip": yt_res.is_relevant_to_trip,
                "mismatch_reason": yt_res.mismatch_reason,
                "spots": [s.model_dump(mode="json") for s in yt_res.spots],
            }
            agent_msg = ChatMessage(
                trip_id=trip_id,
                sender_name="Trip+ AI",
                sender_type=ChatSenderType.AI_AGENT,
                content=yt_res.agent_reply_text,
                structured_card_json=json.dumps(card_payload),
            )
            db.add(agent_msg)
        except Exception as exc:
            agent_msg = ChatMessage(
                trip_id=trip_id,
                sender_name="Trip+ AI",
                sender_type=ChatSenderType.AI_AGENT,
                content=f"Trip+ couldn't extract places from that video ({exc}).",
            )
            db.add(agent_msg)

    # Case A: Image attached with @trip+ (or explicit receipt upload in chat)
    elif payload.image_data_url and mentions_agent:
        try:
            _, exp_resp = await create_expense_from_bill_image(
                db=db,
                trip=trip,
                image_data_url=payload.image_data_url,
                note=payload.content,
                sender_name=user_msg.sender_name,
            )
            expense_updated = True
            per_person = (
                exp_resp.split_between[0].share_amount if exp_resp.split_between else exp_resp.total_amount
            )
            sym = "$" if exp_resp.currency == "USD" else "₹" if exp_resp.currency == "INR" else f"{exp_resp.currency} "
            card_payload = {
                "type": "EXPENSE_ADDED",
                "expense": exp_resp.model_dump(mode="json"),
            }
            agent_msg = ChatMessage(
                trip_id=trip_id,
                sender_name="Trip+ AI",
                sender_type=ChatSenderType.SYSTEM_EVENT,
                content=(
                    f"Trip+ logged {sym}{exp_resp.total_amount:,.0f} for {exp_resp.merchant_or_title} "
                    f"({sym}{per_person:,.0f}/person)"
                ),
                structured_card_json=json.dumps(card_payload),
            )
            db.add(agent_msg)
        except Exception as exc:
            agent_msg = ChatMessage(
                trip_id=trip_id,
                sender_name="Trip+ AI",
                sender_type=ChatSenderType.AI_AGENT,
                content=f"I couldn't read that bill image cleanly ({exc}). Try a clearer photo or crop to the total.",
            )
            db.add(agent_msg)

    # Case B: Text command with @trip+ -> parse MODIFY_SCHEDULE / ADD_EXPENSE / QUERY_TRIP
    elif mentions_agent:
        try:
            existing_items = (
                await db.execute(
                    select(ScheduleItem)
                    .where(ScheduleItem.trip_id == trip_id)
                    .order_by(ScheduleItem.day_number.asc(), ScheduleItem.start_time_iso.asc())
                )
            ).scalars().all()
            items_context = [
                {
                    "id": s.id,
                    "day_number": s.day_number,
                    "time_slot": s.time_slot,
                    "exact_time": s.exact_time,
                    "title": s.title,
                    "city_or_area": s.city_or_area,
                }
                for s in existing_items
            ]

            start_ref = trip.start_date.isoformat() if trip.start_date else datetime.now(timezone.utc).isoformat()
            end_ref = trip.end_date.isoformat() if trip.end_date else start_ref
            cmd = await parse_trip_agent_command(
                content=payload.content,
                destination_city=trip.destination_city,
                start_date_iso=start_ref,
                end_date_iso=end_ref,
                current_time_iso=datetime.now(timezone.utc).isoformat(),
                schedule_items=items_context,
            )

            # Deterministic guard: explicit currency + amount (e.g. "$400", "₹850") routes to ADD_EXPENSE
            if cmd.intent not in ("ADD_EXPENSE", "SUGGEST_OPTIONS"):
                curr_match = re.search(
                    r"(\$|₹|€|\brs\.?|\binr|\busd)\s*(\d[\d,]*(?:\.\d+)?)",
                    payload.content,
                    re.IGNORECASE,
                )
                if curr_match and not re.search(r"\b(suggest|under|below|budget|recommend)\b", payload.content, re.I):
                    sym_raw = curr_match.group(1).lower()
                    amt_val = float(curr_match.group(2).replace(",", ""))
                    curr_code = "USD" if ("$" in sym_raw or "usd" in sym_raw) else "EUR" if "€" in sym_raw else "INR"
                    lower_msg = payload.content.lower()
                    inferred_cat = (
                        "STAY" if any(k in lower_msg for k in ("hotel", "stay", "resort", "hostel", "room"))
                        else "CAB" if any(k in lower_msg for k in ("cab", "taxi", "uber", "ola", "auto", "flight", "bus", "train"))
                        else "FOOD" if any(k in lower_msg for k in ("food", "dinner", "lunch", "breakfast", "cafe", "coffee", "meal"))
                        else "OTHER"
                    )
                    cleaned_title = re.sub(r"@trip\+", "", payload.content, flags=re.I)
                    cleaned_title = cleaned_title.replace(curr_match.group(0), "")
                    cleaned_title = re.sub(r"\b(add|log|record|for|expense|spent|paid)\b", " ", cleaned_title, flags=re.I)
                    cleaned_title = re.sub(r"\s+", " ", cleaned_title).strip(" .,-").title() or "Trip Expense"
                    from app.schemas.llm import ChatExpensePayload
                    cmd.intent = "ADD_EXPENSE"
                    cmd.schedule_operations = []
                    cmd.expense = ChatExpensePayload(
                        merchant_or_title=cleaned_title,
                        total_amount=amt_val,
                        currency=curr_code,
                        category=inferred_cat,
                        paid_by_name=None,
                        split_equally=True,
                    )
            card_json: str | None = None
            reply_text = cmd.agent_reply_text
            sender_type = ChatSenderType.AI_AGENT

            if cmd.intent == "ADD_EXPENSE" and cmd.expense and cmd.expense.total_amount > 0:
                _, exp_resp = await create_expense_record(
                    db=db,
                    trip=trip,
                    merchant_or_title=cmd.expense.merchant_or_title,
                    total_amount=cmd.expense.total_amount,
                    currency=cmd.expense.currency,
                    category=cmd.expense.category,
                    note=payload.content,
                    sender_name=user_msg.sender_name,
                    paid_by_name=cmd.expense.paid_by_name,
                )
                per_person = (
                    exp_resp.split_between[0].share_amount if exp_resp.split_between else exp_resp.total_amount
                )
                sym = "$" if exp_resp.currency == "USD" else "₹" if exp_resp.currency == "INR" else f"{exp_resp.currency} "
                expense_updated = True
                sender_type = ChatSenderType.SYSTEM_EVENT
                reply_text = (
                    f"Trip+ logged {sym}{exp_resp.total_amount:,.0f} {exp_resp.merchant_or_title} "
                    f"({sym}{per_person:,.0f}/person)"
                )
                card_json = json.dumps({
                    "type": "EXPENSE_ADDED",
                    "expense": exp_resp.model_dump(mode="json"),
                })
            elif cmd.intent == "SUGGEST_OPTIONS" and cmd.cards:
                card_json = json.dumps({
                    "type": "SUGGESTIONS",
                    "quick_chips": cmd.quick_chips,
                    "cards": [c.model_dump(mode="json") for c in cmd.cards],
                })
            elif cmd.intent == "MODIFY_SCHEDULE" and cmd.schedule_operations:
                added_items: list[ScheduleItemResponse] = []
                updated_items: list[ScheduleItemResponse] = []
                removed_count = 0

                for op in cmd.schedule_operations:
                    if op.action == "REMOVE" and op.target_item_id:
                        res = await db.execute(
                            delete(ScheduleItem).where(
                                ScheduleItem.id == op.target_item_id,
                                ScheduleItem.trip_id == trip_id,
                            )
                        )
                        if res.rowcount:
                            removed_count += res.rowcount
                    elif op.action == "UPDATE" and op.target_item_id:
                        target = (
                            await db.execute(
                                select(ScheduleItem).where(
                                    ScheduleItem.id == op.target_item_id,
                                    ScheduleItem.trip_id == trip_id,
                                )
                            )
                        ).scalars().first()
                        if target:
                            if op.day_number is not None:
                                target.day_number = op.day_number
                            if op.time_slot is not None:
                                target.time_slot = op.time_slot
                            if op.exact_time is not None:
                                target.exact_time = op.exact_time
                            if op.type is not None:
                                target.type = ScheduleItemType(op.type)
                            if op.title is not None:
                                target.title = op.title
                            if op.city_or_area is not None:
                                target.city_or_area = op.city_or_area
                            if op.location_address is not None:
                                target.location = op.location_address
                            if op.notes is not None:
                                target.notes = op.notes

                            day_num = max(1, target.day_number or 1)
                            cal_date = (
                                (trip.start_date.date() + timedelta(days=day_num - 1)).isoformat()
                                if trip.start_date
                                else None
                            )
                            target.calendar_date = cal_date
                            time_part = SLOT_TIME_MAP.get(target.time_slot or "MORNING", "09:00:00")
                            target.start_time_iso = (
                                f"{cal_date}T{time_part}+05:30"
                                if cal_date
                                else f"2099-01-{day_num:02d}T{time_part}+05:30"
                            )
                            await db.flush()
                            updated_items.append(ScheduleItemResponse.model_validate(target))
                    elif op.action == "ADD" and op.title:
                        day_num = max(1, op.day_number or 1)
                        slot = op.time_slot or "MORNING"
                        cal_date = (
                            (trip.start_date.date() + timedelta(days=day_num - 1)).isoformat()
                            if trip.start_date
                            else None
                        )
                        time_part = SLOT_TIME_MAP.get(slot, "09:00:00")
                        iso_key = (
                            f"{cal_date}T{time_part}+05:30"
                            if cal_date
                            else f"2099-01-{day_num:02d}T{time_part}+05:30"
                        )
                        sched = ScheduleItem(
                            trip_id=trip_id,
                            day_number=day_num,
                            calendar_date=cal_date,
                            time_slot=slot,
                            exact_time=op.exact_time,
                            type=ScheduleItemType(op.type or "ACTIVITY"),
                            title=op.title,
                            city_or_area=op.city_or_area,
                            location=op.location_address or op.city_or_area,
                            start_time_iso=iso_key,
                            notes=op.notes,
                            source="CHAT_AGENT",
                            added_by=user_msg.sender_name,
                        )
                        db.add(sched)
                        await db.flush()
                        added_items.append(ScheduleItemResponse.model_validate(sched))

                primary_item = (added_items[0] if added_items else (updated_items[0] if updated_items else None))
                sender_type = ChatSenderType.SYSTEM_EVENT
                if primary_item and removed_count == 0 and len(added_items) == 1:
                    time_hint = primary_item.exact_time or primary_item.time_slot
                    reply_text = f"Trip+ added {primary_item.title} to Day {primary_item.day_number} • {time_hint}"
                card_json = json.dumps({
                    "type": "SCHEDULE_UPDATED",
                    "schedule_item": primary_item.model_dump(mode="json") if primary_item else None,
                    "added_count": len(added_items),
                    "updated_count": len(updated_items),
                    "removed_count": removed_count,
                })

            agent_msg = ChatMessage(
                trip_id=trip_id,
                sender_name="Trip+ AI",
                sender_type=sender_type,
                content=reply_text,
                structured_card_json=card_json,
            )
            db.add(agent_msg)
        except Exception as exc:
            agent_msg = ChatMessage(
                trip_id=trip_id,
                sender_name="Trip+ AI",
                sender_type=ChatSenderType.AI_AGENT,
                content=f"Sorry, I hit a snag parsing that command: {exc}",
            )
            db.add(agent_msg)

    await db.commit()
    await db.refresh(user_msg)
    if agent_msg:
        await db.refresh(agent_msg)

    updated_expenses: list[ExpenseResponse] | None = None
    updated_balances: BalancesResponse | None = None
    if expense_updated:
        updated_expenses = await list_expenses(trip_id, user, db)
        updated_balances = await get_trip_balances(trip_id, user, db)

    return SendChatResponse(
        user_message=ChatMessageResponse.model_validate(user_msg),
        agent_message=ChatMessageResponse.model_validate(agent_msg) if agent_msg else None,
        expenses=updated_expenses,
        balances=updated_balances,
    )


@router.post("/schedule/{item_id}/vote", response_model=ScheduleItemResponse)
async def upvote_schedule_item(
    trip_id: str,
    item_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ScheduleItemResponse:
    """Increment group upvote count on a schedule item."""
    trip = (
        await db.execute(select(Trip).where(Trip.id == trip_id, Trip.user_id == user.id))
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")

    item = (
        await db.execute(
            select(ScheduleItem).where(
                ScheduleItem.id == item_id, ScheduleItem.trip_id == trip_id
            )
        )
    ).scalars().first()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Schedule item not found.")

    item.votes_count += 1
    await db.commit()
    await db.refresh(item)
    return ScheduleItemResponse.model_validate(item)

"""Expense scanning (Vision OCR) and net balance settlement endpoints."""

import json
import re
import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.expense import Expense
from app.models.trip import Trip
from app.models.trip_member import MemberRole, TripMember
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.trip import (
    BalancesResponse,
    ExpenseLineItem,
    ExpenseResponse,
    ExpenseSplitShare,
    MemberBalance,
    SettlementInstruction,
)
from app.services.groq_service import extract_bill_from_image

router = APIRouter(prefix="/api/trips/{trip_id}", tags=["expenses"])


FALLBACK_FX_TO_INR: dict[str, float] = {
    "INR": 1.0,
    "USD": 84.5,
    "EUR": 91.0,
    "GBP": 107.0,
    "AED": 23.0,
    "SGD": 63.0,
    "THB": 2.45,
    "AUD": 55.0,
    "CAD": 60.0,
    "JPY": 0.55,
}


async def convert_to_inr(amount: float, currency: str) -> tuple[float, float]:
    """Convert a foreign currency amount to INR using live FX rates with offline fallback."""
    code = (currency or "INR").strip().upper()
    if code == "INR":
        return round(amount, 2), 1.0

    rate = FALLBACK_FX_TO_INR.get(code, 84.5)
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            resp = await client.get(f"https://open.er-api.com/v6/latest/{code}")
            if resp.status_code == 200:
                inr_rate = resp.json().get("rates", {}).get("INR")
                if isinstance(inr_rate, (int, float)) and inr_rate > 0:
                    rate = float(inr_rate)
    except Exception:
        pass

    return round(amount * rate, 2), rate


class ScanExpenseRequest(BaseModel):
    image_data_url: str
    note: str | None = None
    paid_by_member_id: str | None = None


def _serialize_expense(exp: Expense, member_names: dict[str, str]) -> ExpenseResponse:
    try:
        split_raw = json.loads(exp.split_between_json or "[]")
    except json.JSONDecodeError:
        split_raw = []
    try:
        items_raw = json.loads(exp.line_items_json or "[]")
    except json.JSONDecodeError:
        items_raw = []

    paid_name = member_names.get(exp.paid_by_member_id or "", "Owner")
    return ExpenseResponse(
        id=exp.id,
        trip_id=exp.trip_id,
        booking_id=exp.booking_id,
        merchant_or_title=exp.merchant_or_title,
        category=exp.category,
        total_amount=exp.total_amount,
        currency=exp.currency,
        paid_by_member_id=exp.paid_by_member_id,
        paid_by_name=paid_name,
        split_between=[ExpenseSplitShare.model_validate(s) for s in split_raw],
        receipt_image_url=exp.receipt_image_url,
        line_items=[ExpenseLineItem.model_validate(i) for i in items_raw],
        created_at=exp.created_at,
    )


async def create_expense_record(
    db: AsyncSession,
    trip: Trip,
    merchant_or_title: str,
    total_amount: float,
    currency: str = "INR",
    category: str = "OTHER",
    note: str | None = None,
    sender_name: str | None = None,
    paid_by_name: str | None = None,
    paid_by_member_id: str | None = None,
    receipt_image_url: str | None = None,
    line_items: list[dict] | None = None,
) -> tuple[Expense, ExpenseResponse]:
    """Create an Expense split across all trip_members with automatic INR conversion."""
    members = (
        await db.execute(
            select(TripMember)
            .where(TripMember.trip_id == trip.id)
            .order_by(TripMember.joined_at.asc())
        )
    ).scalars().all()
    if not members:
        owner = TripMember(
            trip_id=trip.id,
            name=sender_name or "Owner",
            avatar_color="#0284C7",
            role=MemberRole.OWNER,
        )
        db.add(owner)
        await db.flush()
        members = [owner]

    member_names = {m.id: m.name for m in members}

    payer = None
    if paid_by_member_id:
        payer = next((m for m in members if m.id == paid_by_member_id), None)
    if payer is None and paid_by_name:
        target = paid_by_name.strip().lower()
        payer = next((m for m in members if m.name.lower() == target or target in m.name.lower()), None)
    if payer is None and note:
        match = re.search(r"paid\s+by\s+([A-Za-z0-9_ ]+)", note, re.IGNORECASE)
        if match:
            target = match.group(1).strip().lower()
            payer = next((m for m in members if m.name.lower() in target or target in m.name.lower()), None)
    if payer is None and sender_name:
        payer = next((m for m in members if m.name.lower() == sender_name.lower()), None)
    if payer is None:
        payer = members[0]

    orig_currency = (currency or "INR").strip().upper()
    inr_total, fx_rate = await convert_to_inr(float(total_amount), orig_currency)

    per_person = round(inr_total / len(members), 2)
    split_list = [
        {
            "member_id": m.id,
            "member_name": m.name,
            "share_amount": per_person,
        }
        for m in members
    ]
    converted_items = [
        {"name": i["name"], "price": round(float(i["price"]) * fx_rate, 2)}
        for i in (line_items or [])
    ]
    title = (
        f"{merchant_or_title} ({orig_currency} {total_amount:.2f})"
        if orig_currency != "INR"
        else merchant_or_title
    )

    expense = Expense(
        trip_id=trip.id,
        merchant_or_title=title,
        category=category,
        total_amount=inr_total,
        currency="INR",
        paid_by_member_id=payer.id,
        split_between_json=json.dumps(split_list),
        receipt_image_url=receipt_image_url,
        line_items_json=json.dumps(converted_items),
    )
    db.add(expense)
    await db.flush()
    return expense, _serialize_expense(expense, member_names)


async def create_expense_from_bill_image(
    db: AsyncSession,
    trip: Trip,
    image_data_url: str,
    note: str | None = None,
    sender_name: str | None = None,
    paid_by_member_id: str | None = None,
) -> tuple[Expense, ExpenseResponse]:
    """Run qwen/qwen3.8-27b Vision OCR on a bill image and split across trip_members."""
    bill = await extract_bill_from_image(image_data_url, note)
    if not bill.is_valid_bill or bill.total_amount <= 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Could not detect a valid bill or total amount in that image.",
        )

    return await create_expense_record(
        db=db,
        trip=trip,
        merchant_or_title=bill.merchant_name,
        total_amount=float(bill.total_amount),
        currency=bill.currency or "INR",
        category=bill.category,
        note=note,
        sender_name=sender_name,
        paid_by_member_id=paid_by_member_id,
        receipt_image_url=image_data_url,
        line_items=[{"name": i.name, "price": i.price} for i in bill.items],
    )


@router.get("/expenses", response_model=list[ExpenseResponse])
async def list_expenses(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ExpenseResponse]:
    """List all expenses for a trip."""
    trip = (
        await db.execute(select(Trip).where(Trip.id == trip_id, Trip.user_id == user.id))
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")

    members = (
        await db.execute(select(TripMember).where(TripMember.trip_id == trip_id))
    ).scalars().all()
    member_names = {m.id: m.name for m in members}

    expenses = (
        await db.execute(
            select(Expense)
            .where(Expense.trip_id == trip_id)
            .order_by(Expense.created_at.desc())
        )
    ).scalars().all()
    return [_serialize_expense(e, member_names) for e in expenses]


@router.post("/expenses/scan", response_model=ExpenseResponse)
async def scan_expense_bill(
    trip_id: str,
    payload: ScanExpenseRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ExpenseResponse:
    """Upload a bill image directly from the Expenses Tab for qwen/qwen3.8-27b OCR & auto-split."""
    trip = (
        await db.execute(select(Trip).where(Trip.id == trip_id, Trip.user_id == user.id))
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")

    try:
        _, serialized = await create_expense_from_bill_image(
            db=db,
            trip=trip,
            image_data_url=payload.image_data_url,
            note=payload.note,
            paid_by_member_id=payload.paid_by_member_id,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Vision OCR failed: {exc}",
        ) from exc

    await db.commit()
    return serialized


@router.get("/balances", response_model=BalancesResponse)
async def get_trip_balances(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> BalancesResponse:
    """Compute net balances and simplified 'Who owes whom' settlements across trip_members."""
    trip = (
        await db.execute(select(Trip).where(Trip.id == trip_id, Trip.user_id == user.id))
    ).scalars().first()
    if not trip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found.")

    members = (
        await db.execute(
            select(TripMember)
            .where(TripMember.trip_id == trip_id)
            .order_by(TripMember.joined_at.asc())
        )
    ).scalars().all()
    expenses = (
        await db.execute(select(Expense).where(Expense.trip_id == trip_id))
    ).scalars().all()

    paid_map: dict[str, float] = {m.id: 0.0 for m in members}
    owed_map: dict[str, float] = {m.id: 0.0 for m in members}
    member_map = {m.id: m for m in members}

    total_spend = 0.0
    for exp in expenses:
        total_spend += exp.total_amount
        if exp.paid_by_member_id and exp.paid_by_member_id in paid_map:
            paid_map[exp.paid_by_member_id] += exp.total_amount
        try:
            splits = json.loads(exp.split_between_json or "[]")
        except json.JSONDecodeError:
            splits = []
        for s in splits:
            mid = s.get("member_id")
            if mid in owed_map:
                owed_map[mid] += float(s.get("share_amount", 0.0))

    member_balances: list[MemberBalance] = []
    creditors: list[list] = []
    debtors: list[list] = []

    for m in members:
        paid = round(paid_map[m.id], 2)
        owed = round(owed_map[m.id], 2)
        net = round(paid - owed, 2)
        member_balances.append(
            MemberBalance(
                member_id=m.id,
                name=m.name,
                avatar_color=m.avatar_color,
                paid_total=paid,
                owed_total=owed,
                net_balance=net,
            )
        )
        if net > 0.01:
            creditors.append([m.id, net])
        elif net < -0.01:
            debtors.append([m.id, -net])

    # Greedy min-cash-flow settlement
    settlements: list[SettlementInstruction] = []
    i, j = 0, 0
    while i < len(debtors) and j < len(creditors):
        d_id, d_amt = debtors[i]
        c_id, c_amt = creditors[j]
        settle = round(min(d_amt, c_amt), 2)
        if settle > 0:
            settlements.append(
                SettlementInstruction(
                    from_member_id=d_id,
                    from_name=member_map[d_id].name,
                    to_member_id=c_id,
                    to_name=member_map[c_id].name,
                    amount=settle,
                    currency="INR",
                )
            )
        debtors[i][1] = round(d_amt - settle, 2)
        creditors[j][1] = round(c_amt - settle, 2)
        if debtors[i][1] <= 0.01:
            i += 1
        if creditors[j][1] <= 0.01:
            j += 1

    return BalancesResponse(
        trip_id=trip_id,
        total_trip_spend=round(total_spend, 2),
        currency="INR",
        member_balances=member_balances,
        settlements=settlements,
    )

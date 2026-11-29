"use client";

import { useEffect, useState } from "react";
import {
  Calendar,
  Compass,
  FileCheck2,
  FileUp,
  MapPin,
  Mountain,
  Plane,
  QrCode,
  Share2,
  Sparkles,
  Ticket,
  Trash2,
  UserPlus,
  Utensils,
  Wallet,
} from "lucide-react";
import { deleteTrip, updateTripDates } from "@/lib/api";
import type {
  BalancesResponse,
  Booking,
  Expense,
  ScheduleItem,
  ScheduleItemType,
  Trip,
} from "@/types/trip";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp-share";
import { DocsPassesView } from "./DocsPassesView";
import { ExpensesPanel } from "./ExpensesPanel";
import { MissingLegNudge } from "./MissingLegNudge";
import { TripPlusLogo } from "@/components/shared/TripPlusLogo";

export type TripCardSection = "PLAN" | "BOOKINGS" | "DOCS" | "EXPENSES";

interface UnifiedTimelineProps {
  trip: Trip;
  isOnline: boolean;
  totalSpend: number;
  activeSection: TripCardSection;
  onSectionChange: (section: TripCardSection) => void;
  highlightedScheduleId?: string | null;
  highlightedBookingId?: string | null;
  highlightedExpenseId?: string | null;
  onOpenGatePass: (booking: Booking) => void;
  onOpenInvite: () => void;
  onOpenIngest: () => void;
  onSyncGmail?: () => void;
  syncing?: boolean;
  onMemberDocUploaded?: () => Promise<void>;
  onReviewSuggestions: () => void;
  refreshingSuggestions?: boolean;
  expenses: Expense[];
  balances: BalancesResponse | null;
  onExpenseAdded: () => Promise<void>;
  onTripUpdated: (updated: Trip) => Promise<void>;
  onTripDeleted: (tripId: string) => Promise<void>;
}

type TimelineEntry =
  | { kind: "BOOKING"; sortTime: number; booking: Booking }
  | { kind: "SCHEDULE"; sortTime: number; item: ScheduleItem };

const SCHEDULE_ICON: Record<ScheduleItemType, typeof Mountain> = {
  FLIGHT: Plane,
  TREK: Mountain,
  FOOD: Utensils,
  ACTIVITY: Compass,
  TRANSIT: Compass,
  STAY: Compass,
};

function getTodayLocalIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function UnifiedTimeline({
  trip,
  isOnline,
  totalSpend,
  activeSection,
  onSectionChange,
  highlightedScheduleId,
  highlightedBookingId,
  highlightedExpenseId,
  onOpenGatePass,
  onOpenInvite,
  onOpenIngest,
  onSyncGmail,
  syncing = false,
  onMemberDocUploaded,
  onReviewSuggestions,
  refreshingSuggestions = false,
  expenses,
  balances,
  onExpenseAdded,
  onTripUpdated,
  onTripDeleted,
}: UnifiedTimelineProps) {
  const todayIso = getTodayLocalIso();
  const bookings = trip.bookings || [];
  const scheduleItems = trip.schedule_items || [];
  const members = trip.members || [];
  const linkedBookingIds = new Set(
    scheduleItems.map((s) => s.linked_booking_id).filter(Boolean)
  );

  const dayNumbers = Array.from(
    new Set(scheduleItems.map((s) => s.day_number || 1))
  ).sort((a, b) => a - b);

  const [selectedDay, setSelectedDay] = useState<number>(dayNumbers[0] ?? 1);

  useEffect(() => {
    setSelectedDay(dayNumbers[0] ?? 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.id]);

  const activeDay = dayNumbers.includes(selectedDay)
    ? selectedDay
    : (dayNumbers[0] ?? 1);

  const activeDaySample = scheduleItems.find(
    (s) => (s.day_number || 1) === activeDay
  );
  const activeDayDate = activeDaySample?.calendar_date || null;

  const filteredSchedule =
    dayNumbers.length > 0
      ? scheduleItems.filter((s) => (s.day_number || 1) === activeDay)
      : [];

  const filteredBookings = bookings.filter((b) => {
    if (linkedBookingIds.has(b.id)) return false;
    if (dayNumbers.length === 0) return true;
    const bDate = b.departure_at ? b.departure_at.slice(0, 10) : null;
    if (activeDayDate && bDate) return bDate === activeDayDate;
    return activeDay === dayNumbers[0];
  });

  const entries: TimelineEntry[] = [
    ...filteredBookings.map((b) => ({
      kind: "BOOKING" as const,
      sortTime: new Date(b.departure_at).getTime(),
      booking: b,
    })),
    ...filteredSchedule.map((s) => ({
      kind: "SCHEDULE" as const,
      sortTime: s.start_time_iso ? new Date(s.start_time_iso).getTime() : 0,
      item: s,
    })),
  ].sort((a, b) => a.sortTime - b.sortTime);
  const [datePopoverOpen, setDatePopoverOpen] = useState(false);
  const [newStartDate, setNewStartDate] = useState(
    trip.start_date && trip.start_date.slice(0, 10) >= todayIso
      ? trip.start_date.slice(0, 10)
      : todayIso
  );
  const [autoSyncGmail, setAutoSyncGmail] = useState(true);
  const [savingDates, setSavingDates] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const dateBadgeText =
    trip.start_date && trip.end_date
      ? `${new Date(trip.start_date).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
        })} – ${new Date(trip.end_date).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
        })}`
      : null;

  async function handleApplyDates(e: React.FormEvent) {
    e.preventDefault();
    if (newStartDate < todayIso) {
      setDateError("Start date cannot be in the past.");
      return;
    }
    setDateError(null);
    setSavingDates(true);
    try {
      const updated = await updateTripDates(trip.id, {
        start_date: newStartDate,
        auto_sync_gmail: autoSyncGmail,
      });
      await onTripUpdated(updated);
      setDatePopoverOpen(false);
    } catch (err) {
      setDateError(
        err instanceof Error ? err.message : "Could not update trip dates."
      );
    } finally {
      setSavingDates(false);
    }
  }

  async function handleDeleteTrip() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 3500);
      return;
    }
    setDeleting(true);
    try {
      await deleteTrip(trip.id);
      await onTripDeleted(trip.id);
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="relative flex flex-col justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-900">
              {trip.title}
            </h2>
            <span className="rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-violet-700">
              {trip.status.replace("_", " ")}
            </span>
            {trip.is_international && (
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-emerald-700">
                International
              </span>
            )}
            {trip.budget_tier && (
              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 font-mono text-[10px] font-medium text-indigo-700">
                <Wallet className="h-3 w-3" />
                {trip.budget_tier}
                {trip.estimated_budget_per_person
                  ? ` · ${trip.estimated_budget_per_person}`
                  : ""}
              </span>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2.5 text-xs text-slate-600">
            {trip.origin_city && (
              <span className="font-medium text-slate-700">
                {trip.origin_city} → {trip.destination_city}
              </span>
            )}
            {dateBadgeText ? (
              <button
                onClick={() => setDatePopoverOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-violet-300 hover:text-violet-700"
                title="Click to shift dates & sync Gmail"
              >
                <Calendar className="h-3.5 w-3.5 text-violet-600" />
                {dateBadgeText}
              </button>
            ) : (
              <button
                onClick={() => setDatePopoverOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700 transition hover:bg-violet-100"
              >
                <Calendar className="h-3.5 w-3.5" />
                Add Travel Dates
              </button>
            )}
            <span>
              · {bookings.length} bookings · {scheduleItems.length} activities
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              onClick={onOpenInvite}
              disabled={!isOnline}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 disabled:opacity-50"
            >
              {members.length > 0 && (
                <div className="flex -space-x-1.5">
                  {members.slice(0, 4).map((m) => (
                    <span
                      key={m.id}
                      className="flex h-4 w-4 items-center justify-center rounded-full border border-white text-[9px] font-bold text-white"
                      style={{ backgroundColor: m.avatar_color }}
                      title={m.name}
                    >
                      {m.name.charAt(0).toUpperCase()}
                    </span>
                  ))}
                </div>
              )}
              <UserPlus className="h-3.5 w-3.5 text-violet-600" />
              Invite Friends
            </button>

            <button
              onClick={onOpenIngest}
              disabled={!isOnline}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 disabled:opacity-50"
            >
              <FileUp className="h-3.5 w-3.5 text-violet-600" />
              + Add Ticket
            </button>

            <a
              href={buildWhatsAppShareUrl(trip)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700"
              title="Shares dates & destination only (PNRs and prices are stripped)"
            >
              <Share2 className="h-3.5 w-3.5 text-violet-600" />
              Share Trip Plan
            </a>

            <button
              onClick={handleDeleteTrip}
              disabled={deleting}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                confirmDelete
                  ? "border-rose-300 bg-rose-600 text-white hover:bg-rose-700"
                  : "border-slate-200 bg-white text-rose-600 hover:border-rose-300 hover:bg-rose-50"
              }`}
              title="Remove this trip plan"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {deleting
                ? "Removing..."
                : confirmDelete
                ? "Confirm Remove"
                : "Remove Plan"}
            </button>
          </div>

          {datePopoverOpen && (
            <form
              onSubmit={handleApplyDates}
              className="mt-3 w-full max-w-sm rounded-xl border border-violet-200 bg-slate-50 p-4 shadow-lg"
            >
              <p className="mb-2 text-xs font-semibold text-slate-900">
                Set or Update Start Date
              </p>
              <input
                type="date"
                min={todayIso}
                required
                value={newStartDate}
                onChange={(e) => {
                  setNewStartDate(e.target.value);
                  setDateError(null);
                }}
                className="mb-2.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900"
              />
              {dateError && (
                <p className="mb-2 text-[11px] text-rose-600">{dateError}</p>
              )}
              <label className="mb-3 flex cursor-pointer items-center gap-2 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  checked={autoSyncGmail}
                  onChange={(e) => setAutoSyncGmail(e.target.checked)}
                  className="accent-violet-600"
                />
                Sync matching Gmail bookings for these dates
              </label>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={savingDates}
                  className="flex-1 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                >
                  {savingDates ? "Syncing..." : "Apply & Sync Dates"}
                </button>
                <button
                  type="button"
                  onClick={() => setDatePopoverOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* 4-Tab In-Card Section Switcher */}
      {(() => {
        const transitAndStayBookings = bookings.filter(
          (b) => !["VISA", "INSURANCE"].includes(b.mode)
        );
        const docItems = bookings.filter((b) =>
          ["VISA", "INSURANCE"].includes(b.mode)
        );
        const idCount = members.filter((m) => Boolean(m.id_doc_name)).length;
        const docsTotal = docItems.length + idCount;

        return (
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => onSectionChange("PLAN")}
              className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                activeSection === "PLAN"
                  ? "border-violet-600 bg-violet-50/60 ring-1 ring-violet-600"
                  : "border-slate-200/80 bg-white hover:border-violet-300 hover:bg-violet-50/40"
              }`}
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-100/80 text-violet-600">
                <Calendar className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900">
                  Trip Plan
                </p>
                <p className="truncate text-[11px] text-slate-500">
                  {scheduleItems.length}{" "}
                  {scheduleItems.length === 1 ? "stop" : "stops"}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSectionChange("BOOKINGS")}
              className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                activeSection === "BOOKINGS"
                  ? "border-violet-600 bg-violet-50/60 ring-1 ring-violet-600"
                  : "border-slate-200/80 bg-white hover:border-violet-300 hover:bg-violet-50/40"
              }`}
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <Ticket className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900">
                  Bookings
                </p>
                <p className="truncate text-[11px] text-slate-500">
                  {transitAndStayBookings.length}{" "}
                  {transitAndStayBookings.length === 1 ? "pass" : "passes"}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSectionChange("DOCS")}
              className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                activeSection === "DOCS"
                  ? "border-violet-600 bg-violet-50/60 ring-1 ring-violet-600"
                  : "border-slate-200/80 bg-white hover:border-violet-300 hover:bg-violet-50/40"
              }`}
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <FileCheck2 className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900">
                  Docs
                </p>
                <p className="truncate text-[11px] text-slate-500">
                  {docsTotal} {docsTotal === 1 ? "doc" : "docs"}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSectionChange("EXPENSES")}
              className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                activeSection === "EXPENSES"
                  ? "border-violet-600 bg-violet-50/60 ring-1 ring-violet-600"
                  : "border-slate-200/80 bg-white hover:border-violet-300 hover:bg-violet-50/40"
              }`}
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <Wallet className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900">
                  Split Ledger
                </p>
                <p className="truncate font-mono text-[11px] font-medium text-slate-600 tabular-nums">
                  ₹{totalSpend.toLocaleString("en-IN")}
                </p>
              </div>
            </button>
          </div>
        );
      })()}

      {activeSection === "BOOKINGS" ? (
        <DocsPassesView
          trip={trip}
          mode="BOOKINGS"
          highlightedBookingId={highlightedBookingId}
          onOpenIngest={onOpenIngest}
          onSyncGmail={onSyncGmail}
          syncing={syncing}
        />
      ) : activeSection === "DOCS" ? (
        <DocsPassesView
          trip={trip}
          mode="DOCS"
          highlightedBookingId={highlightedBookingId}
          onOpenIngest={onOpenIngest}
          onSyncGmail={onSyncGmail}
          syncing={syncing}
          onMemberDocUploaded={onMemberDocUploaded}
        />
      ) : activeSection === "EXPENSES" ? (
        <div className="mt-5 border-t border-slate-200/80 pt-5">
          <ExpensesPanel
            trip={trip}
            expenses={expenses}
            balances={balances}
            highlightedExpenseId={highlightedExpenseId}
            onExpenseAdded={onExpenseAdded}
          />
        </div>
      ) : (
        <>
          <MissingLegNudge
            missingReturnLeg={trip.missing_return_leg}
            missingStay={trip.missing_stay}
            destinationCity={trip.destination_city}
          />

      {scheduleItems.length === 0 ? (
        <div className="mt-5 flex flex-col items-center justify-center rounded-2xl border border-dashed border-violet-200 bg-violet-50/30 px-6 py-10 text-center">
          {refreshingSuggestions ? (
            <div className="relative mb-4 flex h-16 w-16 items-center justify-center">
              <div className="absolute inset-0 animate-pulse rounded-full bg-violet-400/20 blur-md" />
              <div
                className="absolute inset-0 animate-spin rounded-full border-[3px] border-violet-100 border-t-violet-600 border-r-violet-400"
                style={{ animationDuration: "1.2s" }}
              />
              <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-white shadow-sm">
                <TripPlusLogo size={36} showWordmark={false} />
              </div>
            </div>
          ) : (
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-200 bg-white text-violet-600 shadow-xs">
              <Sparkles className="h-5 w-5" />
            </div>
          )}
          <h4 className="text-sm font-semibold text-slate-900">
            {refreshingSuggestions
              ? `Trip+ is preparing stops for ${trip.destination_city}...`
              : "No stops added to your Trip Plan yet"}
          </h4>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            Review the personalized day-by-day places Trip+ prepared for{" "}
            {trip.destination_city}, or add stops anytime via @trip+ chat.
          </p>
          <button
            type="button"
            disabled={refreshingSuggestions || !isOnline}
            onClick={onReviewSuggestions}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-violet-700 disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {refreshingSuggestions
              ? "Generating Trip+ Plan..."
              : (trip.draft_suggestions?.length || 0) > 0
              ? `Review Trip+ Suggestions (${trip.draft_suggestions!.length} stops)`
              : "Generate Trip+ Plan"}
          </button>
        </div>
      ) : (
        <>
          {dayNumbers.length > 0 && (
            <div className="mt-5 border-b border-slate-200/80 pb-3">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-violet-600" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Trip Plan
                  </h3>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600">
                    {scheduleItems.length}{" "}
                    {scheduleItems.length === 1 ? "stop" : "stops"}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={refreshingSuggestions || !isOnline}
                  onClick={onReviewSuggestions}
                  className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-3 py-1 text-[11px] font-semibold text-violet-700 transition hover:bg-violet-100 disabled:opacity-60"
                >
                  <Sparkles className="h-3 w-3" />
                  {refreshingSuggestions
                    ? "Generating..."
                    : (trip.draft_suggestions?.length || 0) > 0
                    ? `Trip+ Suggestions (${trip.draft_suggestions!.length})`
                    : "+ Suggest More"}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {dayNumbers.map((d) => {
                  const sample = scheduleItems.find(
                    (s) => (s.day_number || 1) === d
                  );
                  const calLabel = sample?.calendar_date
                    ? new Date(`${sample.calendar_date}T00:00:00`).toLocaleDateString(
                        "en-IN",
                        { weekday: "short", day: "numeric", month: "short" }
                      )
                    : null;
                  return (
                    <button
                      key={d}
                      onClick={() => setSelectedDay(d)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        activeDay === d
                          ? "bg-violet-600 font-semibold text-white shadow-xs"
                          : "bg-slate-100 text-slate-600 hover:bg-violet-50 hover:text-violet-700"
                      }`}
                    >
                      Day {d}
                      {calLabel ? ` · ${calLabel}` : ""}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

      <div className="mt-4 space-y-3">
        {entries
          .filter((entry): entry is Extract<TimelineEntry, { kind: "SCHEDULE" }> => entry.kind === "SCHEDULE")
          .map((entry) => {
          const { item } = entry;
          const Icon = SCHEDULE_ICON[item.type] || Compass;
          const isHighlighted = highlightedScheduleId === item.id;
          const linkedBooking = item.linked_booking_id
            ? bookings.find((b) => b.id === item.linked_booking_id) || null
            : null;
          const dateLabel = item.calendar_date
            ? `Day ${item.day_number || 1} · ${item.calendar_date}`
            : `Day ${item.day_number || 1}`;

          return (
            <div
              key={`s-${item.id}`}
              id={`schedule-${item.id}`}
              className={`flex flex-col justify-between gap-3 rounded-xl border p-4 transition-all sm:flex-row sm:items-center ${
                isHighlighted
                  ? "border-violet-500 bg-violet-50/70 ring-1 ring-violet-400/50"
                  : linkedBooking
                  ? "border-emerald-200 bg-emerald-50/50"
                  : "border-slate-200/80 bg-slate-50/60 hover:border-violet-300 hover:bg-white"
              }`}
            >
              <div className="flex items-start gap-3.5">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                    linkedBooking
                      ? "border-emerald-200 bg-emerald-100/70 text-emerald-700"
                      : "border-violet-200 bg-violet-50 text-violet-600"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {item.title}
                    </span>
                    <span className="rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-violet-700">
                      {item.type}
                    </span>
                    {linkedBooking ? (
                      <button
                        type="button"
                        onClick={() => onOpenGatePass(linkedBooking)}
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100"
                      >
                        ✓ Ticket found · See in Bookings →
                      </button>
                    ) : item.source === "GROQ_PLANNER" ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 font-mono text-[10px] text-violet-700">
                        <Sparkles className="h-3 w-3" /> Trip+ Planned
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    <span className="font-mono font-medium text-slate-700">
                      {dateLabel}
                    </span>
                    {item.exact_time ? ` · ${item.exact_time}` : ""}
                    {item.time_slot ? ` (${item.time_slot})` : ""}
                    {item.city_or_area ? ` · ${item.city_or_area}` : ""}
                    {item.location && item.location !== item.city_or_area
                      ? ` — ${item.location}`
                      : ""}
                  </p>
                  {item.notes && (
                    <p className="mt-0.5 text-xs text-slate-500">{item.notes}</p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {linkedBooking && (
                  <button
                    onClick={() => onOpenGatePass(linkedBooking)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-violet-700"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    Gate Pass
                  </button>
                )}
                {(item.location || item.city_or_area) && (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      `${item.location || item.city_or_area}, ${trip.destination_city}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-violet-300 hover:text-violet-700"
                  >
                    <MapPin className="h-3.5 w-3.5 text-violet-600" />
                    Map
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>
        </>
      )}
        </>
      )}
    </section>
  );
}

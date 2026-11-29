"use client";

import { useEffect, useState } from "react";
import { Check, MapPin, Sparkles, X } from "lucide-react";
import { batchAddScheduleItems } from "@/lib/api";
import type { PlannedDaySlot, Trip } from "@/types/trip";

interface ReviewStopsModalProps {
  trip: Trip | null;
  suggestions: PlannedDaySlot[];
  onClose: () => void;
  onCommitted: (updated: Trip) => Promise<void>;
}

export function ReviewStopsModal({
  trip,
  suggestions,
  onClose,
  onCommitted,
}: ReviewStopsModalProps) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSelected(new Set(suggestions.map((_, idx) => idx)));
  }, [suggestions]);

  if (!trip || suggestions.length === 0) return null;

  const days = Array.from(
    new Set(suggestions.map((s) => s.day_number))
  ).sort((a, b) => a - b);

  function toggleIndex(idx: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  }

  async function handleCommit() {
    if (!trip) return;
    const chosen = suggestions.filter((_, idx) => selected.has(idx));
    if (chosen.length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      const updated = await batchAddScheduleItems(trip.id, chosen);
      await onCommitted(updated);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-violet-600" />
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Review &amp; Pick Stops — {trip.title}
              </h3>
              <p className="text-xs text-slate-500">
                Uncheck anything you want to skip before adding to your Day Plan.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {days.map((dayNum) => {
            const dayEntries = suggestions
              .map((slot, idx) => ({ slot, idx }))
              .filter((e) => e.slot.day_number === dayNum);
            const selectedInDay = dayEntries.filter((e) =>
              selected.has(e.idx)
            ).length;
            const cal = dayEntries[0]?.slot.calendar_date;
            const calLabel = cal
              ? new Date(`${cal}T00:00:00`).toLocaleDateString("en-IN", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                })
              : null;

            return (
              <div key={dayNum} className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                    Day {dayNum}
                    {calLabel ? ` · ${calLabel}` : ""}
                  </h4>
                  <span className="rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-[11px] font-medium text-violet-700">
                    {selectedInDay} of {dayEntries.length} selected
                  </span>
                </div>

                <div className="space-y-2">
                  {dayEntries.map(({ slot, idx }) => {
                    const isChecked = selected.has(idx);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => toggleIndex(idx)}
                        className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                          isChecked
                            ? "border-violet-300 bg-violet-50/40"
                            : "border-slate-200 bg-slate-50/60 opacity-65"
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                            isChecked
                              ? "border-violet-600 bg-violet-600 text-white"
                              : "border-slate-300 bg-white"
                          }`}
                        >
                          {isChecked && <Check className="h-3.5 w-3.5" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900">
                              {slot.title}
                            </span>
                            <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-violet-700 border border-violet-200">
                              {slot.type}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500">
                              {slot.exact_time} ({slot.time_slot})
                            </span>
                          </div>
                          {slot.city_or_area && (
                            <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-600">
                              <MapPin className="h-3 w-3 text-violet-600" />
                              {slot.city_or_area}
                              {slot.location_address
                                ? ` — ${slot.location_address}`
                                : ""}
                            </p>
                          )}
                          {slot.notes && (
                            <p className="mt-0.5 text-xs text-slate-500">
                              {slot.notes}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            Skip for now
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleCommit}
            className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {saving
              ? "Adding Stops..."
              : `Add ${selected.size} Stops to Trip Plan`}
          </button>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { CalendarOff, Globe, Sparkles, X } from "lucide-react";
import { planNewTrip } from "@/lib/api";
import type { BudgetTier, Trip } from "@/types/trip";
import { LocationAutocomplete } from "@/components/shared/LocationAutocomplete";
import { TripPlusLogo } from "@/components/shared/TripPlusLogo";

interface PlanTripModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (trip: Trip) => Promise<void>;
}

const BUDGET_TIERS: Array<{
  id: BudgetTier;
  label: string;
  hint: string;
}> = [
  { id: "VALUE", label: "Value", hint: "Hostels, buses & street food" },
  { id: "BALANCED", label: "Balanced", hint: "Boutique stays & popular cafes" },
  { id: "LUXURY", label: "Luxury", hint: "5-star resorts & private tours" },
];

function getTodayLocalIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function PlanTripModal({ open, onClose, onCreated }: PlanTripModalProps) {
  const todayIso = getTodayLocalIso();
  const defaultStart = new Date(Date.now() + 7 * 86400000)
    .toISOString()
    .slice(0, 10);

  const [originCity, setOriginCity] = useState("New Delhi, India");
  const [originCountryCode, setOriginCountryCode] = useState<string | null>("IN");
  const [destination, setDestination] = useState("");
  const [destCountryCode, setDestCountryCode] = useState<string | null>(null);
  const [isInternational, setIsInternational] = useState(false);

  const [undated, setUndated] = useState(false);
  const [startDate, setStartDate] = useState(defaultStart);
  const [durationDays, setDurationDays] = useState(5);
  const [budgetTier, setBudgetTier] = useState<BudgetTier>("BALANCED");
  const [travelVibe, setTravelVibe] = useState("Culture, Nature & Food");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  function syncInternationalFlag(origCode: string | null, dCode: string | null) {
    if (origCode && dCode) {
      setIsInternational(origCode.toUpperCase() !== dCode.toUpperCase());
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!originCity.trim() || !destination.trim()) return;
    if (!undated && startDate < todayIso) {
      setError("Start date cannot be in the past. Pick today or a future date.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const trip = await planNewTrip({
        origin_city: originCity.trim(),
        destination: destination.trim(),
        is_international: isInternational,
        start_date: undated ? null : startDate,
        duration_days: Number(durationDays),
        travel_vibe: travelVibe.trim() || undefined,
        budget_tier: budgetTier,
      });
      await onCreated(trip);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not generate trip plan."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      onClick={loading ? undefined : onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {loading ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <div className="relative mb-5 flex h-20 w-20 items-center justify-center">
              <div className="absolute inset-0 animate-pulse rounded-full bg-violet-400/20 blur-md" />
              <div
                className="absolute inset-0 animate-spin rounded-full border-[3px] border-violet-100 border-t-violet-600 border-r-violet-400"
                style={{ animationDuration: "1.2s" }}
              />
              <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow-sm">
                <TripPlusLogo size={42} showWordmark={false} />
              </div>
            </div>
            <h3 className="text-lg font-semibold text-slate-900">
              Planning your {destination} trip...
            </h3>
            <p className="mt-1.5 max-w-sm text-xs text-slate-500">
              Trip+ is mapping your {durationDays}-day {destination} route
              {undated ? " (undated draft)" : ` starting ${startDate}`},
              optimizing travel from {originCity}, and tailoring{" "}
              <strong className="text-violet-600">
                {budgetTier.toLowerCase()}
              </strong>{" "}
              recommendations.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2 text-[11px]">
              <span className="rounded-full border border-violet-200 bg-violet-50 px-3 py-1 font-medium text-violet-700">
                Building Day 1–{durationDays} timeline
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-slate-600">
                Trip+ is checking Gmail for matching tickets...
              </span>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-violet-600" />
                <h3 className="text-base font-semibold text-slate-900">
                  Create &amp; Plan a New Trip
                </h3>
              </div>
              <button
                onClick={onClose}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <LocationAutocomplete
                  label="Origin City"
                  value={originCity}
                  placeholder="Search city (e.g., New Delhi)"
                  allowCountries={false}
                  onChangeText={setOriginCity}
                  onSelect={(sel) => {
                    setOriginCountryCode(sel.countryCode);
                    syncInternationalFlag(sel.countryCode, destCountryCode);
                  }}
                />

                <LocationAutocomplete
                  label="Destination (City or Country)"
                  value={destination}
                  placeholder="e.g., Vietnam, Hanoi, Manali..."
                  allowCountries={true}
                  onChangeText={setDestination}
                  onSelect={(sel) => {
                    setDestCountryCode(sel.countryCode);
                    syncInternationalFlag(originCountryCode, sel.countryCode);
                  }}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_130px]">
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-600">
                      Start Date
                    </label>
                    <button
                      type="button"
                      onClick={() => setUndated((prev) => !prev)}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                        undated
                          ? "bg-violet-50 text-violet-700"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      <CalendarOff className="h-3 w-3" />
                      {undated ? "Undated (Day 1..X)" : "Dates not decided yet"}
                    </button>
                  </div>
                  <input
                    type="date"
                    min={todayIso}
                    disabled={undated}
                    required={!undated}
                    value={undated ? "" : startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 disabled:opacity-40 focus:border-violet-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Duration (Days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={14}
                    required
                    value={durationDays}
                    onChange={(e) => setDurationDays(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600">
                  Budget Style
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {BUDGET_TIERS.map((tier) => {
                    const active = budgetTier === tier.id;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => setBudgetTier(tier.id)}
                        className={`rounded-xl border p-2.5 text-left transition ${
                          active
                            ? "border-violet-600 bg-violet-50 text-violet-900"
                            : "border-slate-200 bg-slate-50/70 text-slate-600 hover:border-violet-300"
                        }`}
                      >
                        <p className="text-xs font-semibold">{tier.label}</p>
                        <p className="mt-0.5 text-[10px] leading-tight text-slate-500">
                          {tier.hint}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Travel Vibe (optional)
                </label>
                <input
                  type="text"
                  value={travelVibe}
                  onChange={(e) => setTravelVibe(e.target.value)}
                  placeholder="e.g., Culture, Nature & Street Food"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={isInternational}
                  onChange={(e) => setIsInternational(e.target.checked)}
                  className="accent-violet-600"
                />
                <Globe className="h-4 w-4 text-violet-600" />
                International Trip (auto-detected from origin &amp; destination)
              </label>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={!destination.trim()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                Start AI Planning
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

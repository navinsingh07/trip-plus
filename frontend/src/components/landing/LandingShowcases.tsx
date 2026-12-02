"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  FileCheck2,
  MapPin,
  Plus,
  QrCode,
  Sparkles,
  Ticket,
  Wallet,
  Youtube,
} from "lucide-react";

export function HeroWorkspaceMockup() {
  const [activeTile, setActiveTile] = useState<
    "PLAN" | "BOOKINGS" | "DOCS" | "LEDGER"
  >("PLAN");

  return (
    <div className="relative rounded-3xl border border-slate-800/80 bg-[#0F172A] p-4 shadow-2xl">
      <div className="mb-3 flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
        </div>
        <span className="rounded-full bg-slate-800 px-2.5 py-0.5 font-mono text-[10px] text-slate-300">
          trip-plus.app/dashboard
        </span>
      </div>

      <div className="rounded-2xl bg-white p-4 text-slate-900 shadow-inner">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Japan Culture Sprint
              </h3>
              <span className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase text-violet-700">
                Upcoming
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              New Delhi → Tokyo · 1 Jan – 5 Jan · 3 members
            </p>
          </div>
          <span className="rounded-lg bg-violet-600 px-2.5 py-1 text-[10px] font-semibold text-white">
            + Add Ticket
          </span>
        </div>

        {/* 4 Utility Tiles */}
        <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            {
              id: "PLAN" as const,
              label: "Trip Plan",
              sub: "14 stops",
              icon: Calendar,
              bg: "bg-violet-100/80 text-violet-600",
            },
            {
              id: "BOOKINGS" as const,
              label: "Bookings",
              sub: "3 passes",
              icon: Ticket,
              bg: "bg-emerald-50 text-emerald-600",
            },
            {
              id: "DOCS" as const,
              label: "Docs",
              sub: "4 docs",
              icon: FileCheck2,
              bg: "bg-indigo-50 text-indigo-600",
            },
            {
              id: "LEDGER" as const,
              label: "Split Ledger",
              sub: "₹48,200",
              icon: Wallet,
              bg: "bg-amber-50 text-amber-600",
            },
          ].map((tile) => {
            const Icon = tile.icon;
            const isActive = activeTile === tile.id;
            return (
              <button
                key={tile.id}
                type="button"
                onClick={() => setActiveTile(tile.id)}
                className={`flex items-center gap-2 rounded-xl border p-2 text-left transition ${
                  isActive
                    ? "border-violet-600 bg-violet-50/70 ring-1 ring-violet-600"
                    : "border-slate-200 bg-white hover:border-violet-300"
                }`}
              >
                <div
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${tile.bg}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-semibold text-slate-900">
                    {tile.label}
                  </p>
                  <p className="truncate text-[10px] text-slate-500">
                    {tile.sub}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Dynamic Preview Body */}
        <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
          {activeTile === "PLAN" && (
            <>
              <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-900">
                      IndiGo 6E-123 Delhi → Tokyo
                    </span>
                    <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      ✓ Ticket found · See in Bookings →
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10px] text-slate-500">
                    Day 1 · 08:00 AM · Terminal 3
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                <div>
                  <span className="text-xs font-semibold text-slate-900">
                    Senso-ji Temple &amp; Nakamise Walk
                  </span>
                  <p className="mt-0.5 text-[10px] text-slate-500">
                    Day 1 · 06:30 PM · Asakusa, Tokyo
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700">
                  <MapPin className="h-3 w-3 text-violet-600" />
                  Maps
                </span>
              </div>
            </>
          )}

          {activeTile === "BOOKINGS" && (
            <div className="flex items-center justify-between rounded-xl border border-violet-200 bg-violet-50/40 p-3">
              <div>
                <span className="rounded-full bg-violet-600 px-2 py-0.5 font-mono text-[9px] font-semibold text-white">
                  FLIGHT GATE PASS
                </span>
                <p className="mt-1 text-xs font-bold text-slate-900">
                  IndiGo 6E-123 · PNR: 6E8K4M
                </p>
                <p className="text-[10px] text-slate-500">
                  Seat 14A · Gate 24B · Offline QR cached
                </p>
              </div>
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-900">
                <QrCode className="h-8 w-8" />
              </div>
            </div>
          )}

          {activeTile === "DOCS" && (
            <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/40 p-3">
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  Japan Official e-Visa &amp; Group IDs
                </p>
                <p className="text-[10px] text-slate-600">
                  e-Visa synced · Aarav, Riya &amp; Kabir Passports saved
                </p>
              </div>
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                Ready
              </span>
            </div>
          )}

          {activeTile === "LEDGER" && (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  Asakusa Ramen &amp; Hotel Split
                </p>
                <p className="text-[10px] text-slate-500">
                  Paid by Aarav · Split 3 ways (₹16,067/person)
                </p>
              </div>
              <span className="font-mono text-xs font-bold text-violet-700">
                ₹48,200
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const SAMPLE_STOPS = [
  {
    title: "IndiGo Flight 6E-123 Delhi → Tokyo",
    tag: "FLIGHT",
    time: "08:00 AM",
    meta: "Est. ₹45,000 · DEL to NRT",
  },
  {
    title: "Khaosan Tokyo Origami Hostel",
    tag: "STAY",
    time: "03:30 PM",
    meta: "Est. ₹2,500/night · Asakusa",
  },
  {
    title: "Senso-ji Temple & Street Food",
    tag: "ACTIVITY",
    time: "06:00 PM",
    meta: "Est. ₹400/person · Nakamise-dori",
  },
];

export function PlanReviewShowcase() {
  const [tier, setTier] = useState<"Value" | "Balanced" | "Luxury">("Balanced");
  const [checked, setChecked] = useState<boolean[]>([true, true, true]);
  const selectedCount = checked.filter(Boolean).length;

  function toggleStop(idx: number) {
    setChecked((prev) => prev.map((v, i) => (i === idx ? !v : v)));
  }

  return (
    <div className="grid gap-4 rounded-3xl border border-slate-200/90 bg-slate-50/80 p-4 shadow-lg sm:grid-cols-2">
      {/* Mini Create Trip Modal */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-slate-900">
          <Sparkles className="h-3.5 w-3.5 text-violet-600" />
          Create &amp; Plan a New Trip
        </div>
        <div className="space-y-2.5 text-[11px]">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-700">
              New Delhi
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-700">
              Tokyo, Japan
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(["Value", "Balanced", "Luxury"] as const).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setTier(b)}
                className={`rounded-lg border px-2 py-1.5 text-center font-semibold transition ${
                  tier === b
                    ? "border-violet-600 bg-violet-50 text-violet-700"
                    : "border-slate-200 bg-white text-slate-600 hover:border-violet-300"
                }`}
              >
                {b}
              </button>
            ))}
          </div>
          <div className="rounded-xl bg-violet-600 py-2 text-center text-xs font-semibold text-white">
            Start AI Planning
          </div>
        </div>
      </div>

      {/* Interactive Review & Pick Stops Drawer */}
      <div className="rounded-2xl border border-violet-200 bg-white p-4 shadow-xs">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-900">
            Review &amp; Pick Stops
          </span>
          <span className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
            {selectedCount} of {SAMPLE_STOPS.length} selected
          </span>
        </div>

        <div className="space-y-2">
          {SAMPLE_STOPS.map((stop, idx) => {
            const isOn = checked[idx];
            return (
              <button
                key={stop.title}
                type="button"
                onClick={() => toggleStop(idx)}
                className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                  isOn
                    ? "border-violet-300 bg-violet-50/40"
                    : "border-slate-200 bg-slate-50/50 opacity-60"
                }`}
              >
                <span
                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                    isOn
                      ? "border-violet-600 bg-violet-600 text-white"
                      : "border-slate-300 bg-white"
                  }`}
                >
                  {isOn && <Check className="h-3 w-3" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-[11px] font-semibold text-slate-900">
                      {stop.title}
                    </span>
                    <span className="font-mono text-[9px] font-semibold text-violet-700">
                      {stop.tag}
                    </span>
                  </div>
                  <p className="truncate text-[10px] text-slate-500">
                    {stop.time} · {stop.meta}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-3 rounded-xl bg-violet-600 py-2 text-center text-[11px] font-semibold text-white">
          Add {selectedCount} {selectedCount === 1 ? "Stop" : "Stops"} to Trip
          Plan
        </div>
      </div>
    </div>
  );
}

export function YouTubeChatShowcase() {
  const [mode, setMode] = useState<"MATCH" | "MISMATCH">("MATCH");
  const [day, setDay] = useState(2);
  const [slot, setSlot] = useState<"Morning" | "Afternoon" | "Evening">(
    "Afternoon"
  );
  const [added, setAdded] = useState(false);

  return (
    <div className="rounded-3xl border border-slate-800/80 bg-[#0F172A] p-4 shadow-2xl">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-semibold text-white">
          Group Chat · @trip+ Researcher
        </span>
        <div className="inline-flex rounded-lg bg-slate-800 p-0.5 text-[10px]">
          <button
            type="button"
            onClick={() => setMode("MATCH")}
            className={`rounded-md px-2 py-1 font-medium transition ${
              mode === "MATCH"
                ? "bg-violet-600 text-white"
                : "text-slate-300 hover:text-white"
            }`}
          >
            Relevant Video
          </button>
          <button
            type="button"
            onClick={() => setMode("MISMATCH")}
            className={`rounded-md px-2 py-1 font-medium transition ${
              mode === "MISMATCH"
                ? "bg-amber-500 text-slate-950"
                : "text-slate-300 hover:text-white"
            }`}
          >
            Mismatch Guardrail
          </button>
        </div>
      </div>

      <div className="space-y-2.5 rounded-2xl bg-[#FAFAFF] p-3.5 text-slate-900">
        {/* User message */}
        <div className="flex justify-end">
          <div className="max-w-[85%] rounded-2xl border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-800 shadow-xs">
            Check this out!{" "}
            <span className="font-medium text-violet-600 underline">
              {mode === "MATCH"
                ? "https://youtube.com/shorts/munich-cafes"
                : "https://youtube.com/shorts/singapore-food"}
            </span>
          </div>
        </div>

        {/* System Pill */}
        <div className="flex justify-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-[10px] font-medium text-slate-600">
            <Sparkles className="h-3 w-3 text-violet-600" />
            Trip+ is watching your YouTube Short &amp; checking fit for Germany...
          </span>
        </div>

        {mode === "MISMATCH" ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="text-xs font-semibold">
                  Not relevant to your Germany trip
                </p>
                <p className="mt-0.5 text-[11px] text-amber-800">
                  Singapore isn&apos;t part of your Germany trip. Show places
                  anyway?
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-violet-200 bg-white p-3 shadow-xs">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
              <Youtube className="h-3.5 w-3.5 text-rose-600" />
              Extracted Stops from YouTube
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    Café Frischhut · Munich
                  </p>
                  <p className="text-[10px] text-slate-500">
                    FOOD · Famous Schmalznudel pastry spot
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700">
                  <MapPin className="h-3 w-3 text-violet-600" />
                  Maps
                </span>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <select
                  value={day}
                  disabled={added}
                  onChange={(e) => setDay(Number(e.target.value))}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-800"
                >
                  <option value={1}>Day 1</option>
                  <option value={2}>Day 2</option>
                  <option value={3}>Day 3</option>
                </select>
                <select
                  value={slot}
                  disabled={added}
                  onChange={(e) =>
                    setSlot(
                      e.target.value as "Morning" | "Afternoon" | "Evening"
                    )
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-800"
                >
                  <option value="Morning">Morning</option>
                  <option value="Afternoon">Afternoon</option>
                  <option value="Evening">Evening</option>
                </select>
                <button
                  type="button"
                  onClick={() => setAdded((a) => !a)}
                  className={`ml-auto inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    added
                      ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "bg-violet-600 text-white hover:bg-violet-700"
                  }`}
                >
                  {added ? (
                    <>
                      <Check className="h-3 w-3" />
                      Added to Day {day}
                    </>
                  ) : (
                    <>
                      <Plus className="h-3 w-3" />
                      Add to Plan
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

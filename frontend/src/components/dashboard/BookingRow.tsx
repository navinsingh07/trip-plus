"use client";

import { useState } from "react";
import {
  Building2,
  Bus,
  Check,
  Copy,
  FileCheck2,
  MapPin,
  Plane,
  QrCode,
  Radio,
  ShieldAlert,
  Ticket,
  Train,
} from "lucide-react";
import type { Booking, BookingMode } from "@/types/trip";
import { buildGoogleMapsLink } from "@/lib/maps-links";

const MODE_ICON: Record<BookingMode, typeof Plane> = {
  FLIGHT: Plane,
  BUS: Bus,
  TRAIN: Train,
  HOTEL: Building2,
  EVENT_ACTIVITY: Ticket,
  VISA: FileCheck2,
  INSURANCE: ShieldAlert,
};

const LIVE_TRACKING_COPY: Partial<Record<BookingMode, string>> = {
  BUS: "Live bus tracking starts once operator updates status",
  FLIGHT: "Live flight tracking starts once airline updates status",
  TRAIN: "Live train status activates closer to departure",
};

interface BookingRowProps {
  booking: Booking;
  onOpenGatePass: (booking: Booking) => void;
}

export function BookingRow({ booking, onOpenGatePass }: BookingRowProps) {
  const [copied, setCopied] = useState(false);
  const Icon = MODE_ICON[booking.mode] || Plane;
  const trackingNote = LIVE_TRACKING_COPY[booking.mode];

  const depTime = new Date(booking.departure_at).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

  async function handleCopyPnr() {
    if (!booking.pnr) return;
    await navigator.clipboard.writeText(booking.pnr);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 transition-all hover:border-violet-300 hover:bg-white hover:shadow-xs sm:flex-row sm:items-center">
      <div className="flex items-start gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700">
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-slate-900">
              {booking.operator}
            </span>
            <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700">
              {booking.mode}
            </span>
            {booking.pnr && (
              <button
                onClick={handleCopyPnr}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-slate-900 hover:border-violet-300"
                title="Copy PNR"
              >
                PNR: {booking.pnr}
                {copied ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3 text-slate-400" />
                )}
              </button>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-600">
            {booking.origin
              ? `${booking.origin} → ${booking.destination}`
              : booking.destination}{" "}
            <span className="text-slate-400">·</span>{" "}
            <span className="font-mono tabular-nums text-slate-500">
              {depTime}
            </span>
          </p>
          {booking.boarding_point && (
            <p className="mt-0.5 text-xs text-slate-500">
              {booking.boarding_point}
              {booking.seat_or_room ? ` · ${booking.seat_or_room}` : ""}
            </p>
          )}
          {trackingNote && (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-slate-100/80 px-2.5 py-1 text-[11px] text-slate-500">
              <Radio className="h-3 w-3 shrink-0 text-violet-600" />
              {trackingNote}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => onOpenGatePass(booking)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-violet-700"
        >
          <QrCode className="h-3.5 w-3.5" />
          Gate Pass
        </button>
        <a
          href={buildGoogleMapsLink(booking)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-violet-300 hover:text-violet-700"
        >
          <MapPin className="h-3.5 w-3.5 text-violet-600" />
          Maps
        </a>
      </div>
    </div>
  );
}

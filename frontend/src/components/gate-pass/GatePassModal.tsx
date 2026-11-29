"use client";

import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, MapPin, X } from "lucide-react";
import { useState } from "react";
import type { Booking } from "@/types/trip";
import { buildGoogleMapsLink } from "@/lib/maps-links";

interface GatePassModalProps {
  booking: Booking | null;
  onClose: () => void;
}

export function GatePassModal({ booking, onClose }: GatePassModalProps) {
  const [copied, setCopied] = useState(false);

  if (!booking) return null;

  const formattedDeparture = new Date(booking.departure_at).toLocaleString(
    "en-IN",
    {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }
  );

  async function copyPnr() {
    if (!booking?.pnr) return;
    await navigator.clipboard.writeText(booking.pnr);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-violet-100 bg-violet-50/80 px-6 py-4">
          <div>
            <span className="inline-block rounded-full bg-violet-600 px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-white">
              {booking.mode} GATE PASS
            </span>
            <h3 className="mt-1 text-base font-bold text-slate-900">
              {booking.operator}
            </h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Gate Pass"
            className="rounded-full p-1.5 text-slate-500 transition hover:bg-violet-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 py-5">
          <div className="mb-4 flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                {booking.mode === "HOTEL" ? "City" : "Route"}
              </p>
              <p className="text-base font-bold text-slate-900">
                {booking.origin
                  ? `${booking.origin} → ${booking.destination}`
                  : booking.destination}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                {booking.mode === "HOTEL" ? "Check-in" : "Departure"}
              </p>
              <p className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                {formattedDeparture}
              </p>
            </div>
          </div>

          <div className="relative my-4 flex items-center">
            <span className="-ml-9 h-6 w-6 rounded-full border border-slate-200 bg-slate-900/20" />
            <div className="w-full border-t-2 border-dashed border-slate-200" />
            <span className="-mr-9 h-6 w-6 rounded-full border border-slate-200 bg-slate-900/20" />
          </div>

          <div className="mb-5 flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-5">
            <QRCodeSVG
              value={booking.qr_payload}
              size={184}
              level="M"
              bgColor="#FFFFFF"
              fgColor="#0F172A"
            />
            <p className="mt-3 font-mono text-[11px] font-medium text-violet-700">
              OFFLINE VERIFIED PASS
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] font-medium uppercase text-slate-500">
                PNR / Code
              </p>
              <div className="mt-0.5 flex items-center justify-between">
                <span className="font-mono text-base font-bold text-slate-900">
                  {booking.pnr || booking.booking_ref || "N/A"}
                </span>
                {booking.pnr && (
                  <button
                    onClick={copyPnr}
                    className="rounded p-1 text-slate-500 hover:bg-slate-200"
                    title="Copy PNR"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] font-medium uppercase text-slate-500">
                {booking.mode === "HOTEL" ? "Room" : "Seat / Berth"}
              </p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900">
                {booking.seat_or_room || "Assigned at gate"}
              </p>
            </div>

            <div className="col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] font-medium uppercase text-slate-500">
                Boarding Point / Address
              </p>
              <p className="mt-0.5 text-sm font-semibold text-slate-900">
                {booking.boarding_point || booking.destination}
              </p>
              {booking.gate_or_platform && (
                <p className="mt-0.5 font-mono text-xs text-violet-700">
                  {booking.gate_or_platform}
                </p>
              )}
            </div>
          </div>

          <a
            href={buildGoogleMapsLink(booking)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700"
          >
            <MapPin className="h-4 w-4 text-white" />
            Open Boarding Point in Google Maps
          </a>
        </div>
      </div>
    </div>
  );
}

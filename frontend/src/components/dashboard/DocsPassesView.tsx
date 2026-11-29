"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertCircle,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  FileCheck2,
  FileUp,
  MapPin,
  QrCode,
  Radio,
  RefreshCw,
  ShieldAlert,
  Ticket,
  Upload,
} from "lucide-react";
import { uploadMemberIdDoc } from "@/lib/api";
import { buildGoogleMapsLink } from "@/lib/maps-links";
import type { Booking, BookingMode, Trip } from "@/types/trip";

interface DocsPassesViewProps {
  trip: Trip;
  mode: "BOOKINGS" | "DOCS";
  highlightedBookingId?: string | null;
  onOpenIngest: () => void;
  onSyncGmail?: () => void;
  syncing?: boolean;
  onMemberDocUploaded?: () => Promise<void>;
}

const LIVE_TRACKING_COPY: Partial<Record<BookingMode, string>> = {
  BUS: "Live bus tracking starts once operator updates status",
  FLIGHT: "Live flight tracking starts once airline updates status",
  TRAIN: "Live train status activates closer to departure",
};

export function DocsPassesView({
  trip,
  mode,
  highlightedBookingId,
  onOpenIngest,
  onSyncGmail,
  syncing = false,
  onMemberDocUploaded,
}: DocsPassesViewProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [uploadingMemberId, setUploadingMemberId] = useState<string | null>(null);

  useEffect(() => {
    if (!highlightedBookingId) return;
    const el = document.getElementById(`pass-card-${highlightedBookingId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightedBookingId, mode]);

  const allBookings = trip.bookings || [];
  const boardingPasses = allBookings.filter(
    (b) => !["VISA", "INSURANCE"].includes(b.mode)
  );
  const vaultDocs = allBookings.filter((b) =>
    ["VISA", "INSURANCE"].includes(b.mode)
  );
  const members = trip.members || [];

  async function copyCode(id: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  async function handleMemberFile(memberId: string, file: File) {
    setUploadingMemberId(memberId);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Failed to read file"));
        reader.readAsDataURL(file);
      });
      await uploadMemberIdDoc(trip.id, memberId, {
        id_doc_name: file.name,
        id_doc_type: "ID_CARD",
        id_doc_url: dataUrl,
      });
      if (onMemberDocUploaded) {
        await onMemberDocUploaded();
      }
    } finally {
      setUploadingMemberId(null);
    }
  }

  if (mode === "BOOKINGS") {
    return (
      <div className="mt-5 space-y-4 border-t border-slate-200/80 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-violet-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Transit, Stays &amp; Event Passes
            </h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600">
              {boardingPasses.length}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {onSyncGmail && (
              <button
                type="button"
                onClick={onSyncGmail}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-violet-300 hover:text-violet-700 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-violet-600 ${syncing ? "animate-spin" : ""}`}
                />
                {syncing ? "Syncing..." : "Sync Gmail"}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenIngest}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-violet-700"
            >
              <FileUp className="h-3.5 w-3.5" />
              Upload Ticket PDF
            </button>
          </div>
        </div>

        {boardingPasses.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
            No flights, buses, trains, or stays added yet. Click{" "}
            <strong className="text-slate-700">Sync Gmail</strong> or{" "}
            <strong className="text-slate-700">Upload Ticket PDF</strong> to
            add one.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {boardingPasses.map((b: Booking) => {
              const isHighlighted = highlightedBookingId === b.id;
              const isPending = b.status === "PENDING_BOOKING";
              const code = b.pnr || b.booking_ref || "N/A";
              const trackingNote = LIVE_TRACKING_COPY[b.mode];
              const formattedDep = new Date(b.departure_at).toLocaleString(
                "en-IN",
                {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                }
              );

              if (isPending) {
                return (
                  <div
                    key={b.id}
                    id={`pass-card-${b.id}`}
                    className={`rounded-2xl border border-amber-200 bg-amber-50/40 p-4 transition ${
                      isHighlighted ? "ring-2 ring-violet-400/60 shadow-md" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="inline-block rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-white">
                            {b.mode}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            <AlertCircle className="h-3 w-3" />
                            Awaiting Ticket
                          </span>
                        </div>
                        <h4 className="mt-2 text-sm font-bold text-slate-900">
                          {b.origin ? `${b.origin} → ${b.destination}` : b.destination}
                        </h4>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {b.operator}
                        </p>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {formattedDep}
                      </span>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      {onSyncGmail && (
                        <button
                          type="button"
                          onClick={onSyncGmail}
                          disabled={syncing}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-violet-300 hover:text-violet-700 disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
                          />
                          {syncing ? "Syncing..." : "Sync Gmail"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onOpenIngest}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-violet-700"
                      >
                        <FileUp className="h-3.5 w-3.5" />
                        Upload Ticket PDF
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={b.id}
                  id={`pass-card-${b.id}`}
                  className={`overflow-hidden rounded-2xl border bg-white transition ${
                    isHighlighted
                      ? "border-violet-500 ring-2 ring-violet-400/50 shadow-md"
                      : "border-slate-200/80 shadow-xs"
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-violet-100 bg-violet-50/70 px-4 py-3">
                    <div className="min-w-0">
                      <span className="inline-block rounded-full bg-violet-600 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-white">
                        {b.mode} PASS
                      </span>
                      <h4 className="mt-1 truncate text-sm font-bold text-slate-900">
                        {b.operator}
                      </h4>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] font-medium text-slate-600">
                        {b.origin ? `${b.origin} → ${b.destination}` : b.destination}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {formattedDep}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                    <div className="flex shrink-0 flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-3">
                      <QRCodeSVG
                        value={b.qr_payload}
                        size={112}
                        level="M"
                        bgColor="#FFFFFF"
                        fgColor="#0F172A"
                      />
                      <span className="mt-1.5 font-mono text-[10px] font-medium text-violet-700">
                        OFFLINE QR
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-2 text-xs">
                      <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                        <div>
                          <p className="text-[10px] font-medium uppercase text-slate-500">
                            PNR / Code
                          </p>
                          <p className="font-mono text-sm font-bold text-slate-900">
                            {code}
                          </p>
                        </div>
                        {code !== "N/A" && (
                          <button
                            type="button"
                            onClick={() => copyCode(b.id, code)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-violet-300"
                          >
                            {copiedId === b.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-600" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3 text-slate-400" />
                                Copy
                              </>
                            )}
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                          <p className="text-[10px] uppercase text-slate-500">
                            {b.mode === "HOTEL" ? "Room" : "Seat / Gate"}
                          </p>
                          <p className="truncate font-mono text-[11px] font-semibold text-slate-800">
                            {b.seat_or_room || b.gate_or_platform || "At gate"}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                          <p className="text-[10px] uppercase text-slate-500">
                            {b.mode === "HOTEL" ? "Address" : "Boarding"}
                          </p>
                          <p className="truncate text-[11px] font-medium text-slate-700">
                            {b.boarding_point || b.destination}
                          </p>
                        </div>
                      </div>

                      {trackingNote && (
                        <div className="inline-flex w-full items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] text-slate-600">
                          <Radio className="h-3 w-3 shrink-0 text-violet-600" />
                          <span className="truncate">{trackingNote}</span>
                        </div>
                      )}

                      <a
                        href={buildGoogleMapsLink(b)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700"
                      >
                        <MapPin className="h-3.5 w-3.5 text-violet-600" />
                        Open in Google Maps
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mt-5 space-y-6 border-t border-slate-200/80 pt-5">
      {/* e-Visas & Travel Insurance */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              e-Visas &amp; Travel Insurance
            </h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600">
              {vaultDocs.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenIngest}
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-violet-700"
          >
            <FileUp className="h-3.5 w-3.5" />
            Upload e-Visa / Insurance PDF
          </button>
        </div>

        {vaultDocs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
            No e-Visas or Travel Insurance policies added yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {vaultDocs.map((doc) => {
              const Icon =
                doc.mode === "INSURANCE"
                  ? ShieldAlert
                  : doc.mode === "EVENT_ACTIVITY"
                  ? Ticket
                  : FileCheck2;
              const isActionRequired = doc.status === "ACTION_REQUIRED";
              const refCode = doc.pnr || doc.booking_ref || "N/A";

              return (
                <div
                  key={doc.id}
                  id={`pass-card-${doc.id}`}
                  className={`flex flex-col justify-between gap-3 rounded-xl border p-4 ${
                    isActionRequired
                      ? "border-amber-200 bg-amber-50/40"
                      : "border-slate-200 bg-slate-50/70"
                  } ${highlightedBookingId === doc.id ? "ring-2 ring-violet-400/50" : ""}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                          isActionRequired
                            ? "border-amber-200 bg-amber-100 text-amber-700"
                            : "border-violet-200 bg-violet-50 text-violet-600"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {doc.operator}
                          </p>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              isActionRequired
                                ? "border-amber-300 bg-amber-100 text-amber-800"
                                : "border-emerald-200 bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {isActionRequired ? "Required" : "Synced / Ready"}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          {isActionRequired
                            ? doc.seat_or_room || "Upload e-Visa PDF or Sync Gmail"
                            : `${doc.mode} · Ref: ${refCode}`}
                        </p>
                        {doc.emergency_helpline && (
                          <p className="text-[11px] text-emerald-700">
                            Helpline: {doc.emergency_helpline}
                          </p>
                        )}
                      </div>
                    </div>

                    {!isActionRequired && (
                      <div className="shrink-0 rounded-lg border border-slate-200 bg-white p-1.5">
                        <QRCodeSVG
                          value={doc.qr_payload}
                          size={52}
                          level="M"
                          bgColor="#FFFFFF"
                          fgColor="#0F172A"
                        />
                      </div>
                    )}
                  </div>

                  {isActionRequired && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={onOpenIngest}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-700"
                      >
                        <FileUp className="h-3.5 w-3.5" />
                        Upload e-Visa PDF
                      </button>
                      {onSyncGmail && (
                        <button
                          type="button"
                          onClick={onSyncGmail}
                          disabled={syncing}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-violet-300 hover:text-violet-700 disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
                          />
                          Sync Gmail
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Group Members' Identity Cards */}
      <div className="space-y-3 border-t border-slate-200/80 pt-5">
        <div className="flex items-center gap-2">
          <CreditCard className="h-4 w-4 text-violet-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Group Members&apos; Identity Cards
          </h3>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600">
            {members.length}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {members.map((m) => {
            const isUploading = uploadingMemberId === m.id;
            return (
              <div
                key={m.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ backgroundColor: m.avatar_color }}
                    >
                      {m.name.charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {m.name}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {m.id_doc_name
                          ? m.id_doc_name
                          : "Passport / Aadhaar / Driving License"}
                      </p>
                    </div>
                  </div>
                  {m.id_doc_name && (
                    <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      Saved
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700">
                    <Upload className="h-3.5 w-3.5 text-violet-600" />
                    {isUploading
                      ? "Uploading..."
                      : m.id_doc_name
                      ? "Replace ID Card"
                      : "+ Upload ID Card"}
                    <input
                      type="file"
                      accept="image/*,.pdf,application/pdf"
                      className="hidden"
                      disabled={isUploading}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleMemberFile(m.id, file);
                      }}
                    />
                  </label>
                  {m.id_doc_url && (
                    <a
                      href={m.id_doc_url}
                      download={m.id_doc_name || "id-card"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 transition hover:bg-violet-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      View
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

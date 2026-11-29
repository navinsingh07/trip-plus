"use client";

import { FileCheck2, FileUp, QrCode, ShieldAlert, Ticket, X } from "lucide-react";
import type { Booking, Trip } from "@/types/trip";

interface DocsVaultModalProps {
  trip: Trip | null;
  open: boolean;
  onClose: () => void;
  onOpenIngest: () => void;
  onOpenGatePass: (booking: Booking) => void;
}

export function DocsVaultModal({
  trip,
  open,
  onClose,
  onOpenIngest,
  onOpenGatePass,
}: DocsVaultModalProps) {
  if (!open || !trip) return null;

  const allBookings = trip.bookings || [];
  const vaultDocs = allBookings.filter((b) =>
    ["VISA", "INSURANCE", "EVENT_ACTIVITY"].includes(b.mode)
  );
  const travelBookings = allBookings.filter(
    (b) => !["VISA", "INSURANCE", "EVENT_ACTIVITY"].includes(b.mode)
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-5 w-5 text-violet-600" />
            <h3 className="text-base font-semibold text-slate-900">
              Docs &amp; Visa Vault — {trip.title}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mb-4 text-xs text-slate-600">
          Store e-Visas, Travel Insurance policies, and event tickets offline
          alongside your boarding passes.
        </p>

        {vaultDocs.length === 0 && travelBookings.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
            <p className="text-xs text-slate-500">
              No Visas, Insurance, or Event passes uploaded yet.
            </p>
          </div>
        ) : (
          <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
            {vaultDocs.length > 0 && (
              <div className="space-y-2">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-violet-700">
                  Visas, Insurance &amp; Passes
                </p>
                {vaultDocs.map((doc) => {
                  const Icon =
                    doc.mode === "INSURANCE"
                      ? ShieldAlert
                      : doc.mode === "EVENT_ACTIVITY"
                      ? Ticket
                      : FileCheck2;
                  return (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-200 bg-violet-50 text-violet-600">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {doc.operator}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {doc.mode} · Ref: {doc.pnr || doc.booking_ref || "N/A"}
                          </p>
                          {doc.emergency_helpline && (
                            <p className="text-[11px] text-emerald-700">
                              Helpline: {doc.emergency_helpline}
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          onClose();
                          onOpenGatePass(doc);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        View Pass
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {travelBookings.length > 0 && (
              <div className="space-y-2">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Confirmed Bookings
                </p>
                {travelBookings.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-violet-600">
                        <Ticket className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {doc.operator}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {doc.mode} · PNR: {doc.pnr || doc.booking_ref || "N/A"}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        onClose();
                        onOpenGatePass(doc);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      View Pass
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenIngest();
          }}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-violet-700"
        >
          <FileUp className="h-4 w-4" />
          Upload e-Visa, Insurance, or Ticket PDF
        </button>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { FileUp, Sparkles, Upload, X } from "lucide-react";
import { ingestTicket } from "@/lib/api";

interface IngestTicketModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}

const SAMPLE_TICKET_TEXT = `Subject: Booking Confirmed - FlixBus Dehradun to New Delhi
Dear Traveller,
Your return bus ticket is confirmed!
Operator: FlixBus India (Volvo AC Sleeper)
PNR: FLX994102
From: Dehradun (ISBT Dehradun, Platform 4)
To: New Delhi (ISBT Kashmere Gate)
Departure: 2026-12-07 21:45 IST
Arrival: 2026-12-08 04:30 IST
Seat: 08B (Upper Sleeper)
Total Fare: INR 849.00`;

export function IngestTicketModal({
  open,
  onClose,
  onSuccess,
}: IngestTicketModalProps) {
  const [rawText, setRawText] = useState("");
  const [pdfBase64, setPdfBase64] = useState<string | undefined>(undefined);
  const [filename, setFilename] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFilename(file.name);
    setError(null);

    if (
      file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf")
    ) {
      const reader = new FileReader();
      reader.onload = () => {
        setPdfBase64(
          typeof reader.result === "string" ? reader.result : undefined
        );
      };
      reader.readAsDataURL(file);
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setRawText(reader.result);
        }
      };
      reader.readAsText(file);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await ingestTicket({
        raw_text: rawText.trim() || undefined,
        pdf_base64: pdfBase64,
        filename,
      });
      await onSuccess();
      setRawText("");
      setPdfBase64(undefined);
      setFilename(undefined);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to extract booking."
      );
    } finally {
      setLoading(false);
    }
  }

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
            <FileUp className="h-5 w-5 text-violet-600" />
            <h3 className="text-base font-semibold text-slate-900">
              Add Ticket (PDF or Paste Email)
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
          Upload any flight, bus, train, or hotel PDF ticket—or paste a
          confirmation email. Trip+ extracts the PNR, clusters it into your
          trips, and generates an offline Gate Pass.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-violet-300 bg-violet-50/60 px-4 py-3 text-xs text-slate-700 transition hover:border-violet-500">
            <span className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-violet-600" />
              {filename ? (
                <strong className="text-violet-700">{filename}</strong>
              ) : (
                "Choose PDF, .txt, or .eml ticket file"
              )}
            </span>
            <span className="rounded-md border border-violet-200 bg-white px-2.5 py-1 text-[11px] font-medium text-violet-700">
              Browse
            </span>
            <input
              type="file"
              accept=".pdf,.txt,.eml,application/pdf,text/plain"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-slate-600">
                Or paste confirmation text
              </label>
              <button
                type="button"
                onClick={() => setRawText(SAMPLE_TICKET_TEXT)}
                className="text-[11px] font-semibold text-violet-600 hover:text-violet-700"
              >
                Load Sample Return Ticket
              </button>
            </div>
            <textarea
              rows={6}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Paste flight, train, bus, or hotel confirmation email text here..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || (!rawText.trim() && !pdfBase64)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {loading ? "Extracting with Trip+..." : "Extract & Add to Trips"}
          </button>
        </form>
      </div>
    </div>
  );
}

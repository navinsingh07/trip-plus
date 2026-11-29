"use client";

import { useState } from "react";
import {
  ArrowRight,
  Camera,
  Receipt,
  Sparkles,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import { scanExpenseBill } from "@/lib/api";
import type { BalancesResponse, Expense, Trip } from "@/types/trip";

interface ExpensesPanelProps {
  trip: Trip;
  expenses: Expense[];
  balances: BalancesResponse | null;
  highlightedExpenseId?: string | null;
  onExpenseAdded: () => Promise<void>;
}

export function ExpensesPanel({
  trip,
  expenses,
  balances,
  highlightedExpenseId,
  onExpenseAdded,
}: ExpensesPanelProps) {
  const members = trip.members || [];
  const [note, setNote] = useState("");
  const [paidById, setPaidById] = useState<string>(members[0]?.id || "");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<Expense | null>(null);

  function readImageFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPreviewUrl(reader.result);
        setError(null);
      }
    };
    reader.readAsDataURL(file);
  }

  function handlePaste(e: React.ClipboardEvent) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          readImageFile(file);
          e.preventDefault();
          break;
        }
      }
    }
  }

  async function handleScanSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!previewUrl) return;
    setScanning(true);
    setError(null);
    try {
      await scanExpenseBill(trip.id, {
        image_data_url: previewUrl,
        note: note.trim() || undefined,
        paid_by_member_id: paidById || undefined,
      });
      setPreviewUrl(null);
      setNote("");
      await onExpenseAdded();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not scan bill image."
      );
    } finally {
      setScanning(false);
    }
  }

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleScanSubmit}
        onPaste={handlePaste}
        className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-violet-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Scan Bill with <code className="text-violet-600">@trip+</code>{" "}
              (Vision AI)
            </h3>
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            qwen/qwen3.8-27b · Ctrl+V paste
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-violet-300 bg-violet-50/50 px-4 py-3 text-xs text-slate-700 transition hover:border-violet-500 hover:bg-violet-50">
            <span className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-violet-600" />
              {previewUrl
                ? "Bill screenshot ready to scan"
                : "Drop, browse, or Ctrl+V paste a restaurant/cab bill image"}
            </span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) readImageFile(file);
              }}
              className="hidden"
            />
          </label>

          <select
            value={paidById}
            onChange={(e) => setPaidById(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800"
          >
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                Paid by {m.name}
              </option>
            ))}
          </select>
        </div>

        {previewUrl && (
          <div className="mt-3 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
            <img
              src={previewUrl}
              alt="Bill preview"
              className="h-14 w-14 rounded-lg object-cover"
            />
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note (e.g., Dinner at Cafe Simla, paid by Riya)"
              className="flex-1 bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setPreviewUrl(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}

        {previewUrl && (
          <button
            type="submit"
            disabled={scanning}
            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {scanning
              ? "Trip+ is reading bill..."
              : `Scan & Split Across ${members.length} Members`}
          </button>
        )}
      </form>

      {balances && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <Wallet className="h-4 w-4 text-violet-600" />
                Net Balances
              </span>
              <span className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                Total: ₹{balances.total_trip_spend.toLocaleString("en-IN")}
              </span>
            </div>
            <div className="space-y-2">
              {balances.member_balances.map((mb) => (
                <div
                  key={mb.member_id}
                  className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: mb.avatar_color }}
                    />
                    <span className="font-medium text-slate-800">
                      {mb.name}
                    </span>
                  </div>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      mb.net_balance >= 0 ? "text-emerald-700" : "text-rose-600"
                    }`}
                  >
                    {mb.net_balance >= 0 ? "+" : "-"}₹
                    {Math.abs(mb.net_balance).toLocaleString("en-IN")}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <span className="mb-3 block text-xs font-semibold uppercase tracking-wider text-slate-500">
              Simplified Settlements
            </span>
            {balances.settlements.length === 0 ? (
              <p className="text-xs text-slate-500">All settled up!</p>
            ) : (
              <div className="space-y-2">
                {balances.settlements.map((s, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-1.5 text-slate-700">
                      <span className="font-semibold text-rose-600">
                        {s.from_name}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                      <span className="font-semibold text-emerald-700">
                        {s.to_name}
                      </span>
                    </div>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                      ₹{s.amount.toLocaleString("en-IN")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
          Trip Expenses ({expenses.length})
        </h3>
        <div className="space-y-2.5">
          {expenses.map((exp) => {
            const perShare =
              exp.split_between[0]?.share_amount ?? exp.total_amount;
            const isHighlighted = highlightedExpenseId === exp.id;
            return (
              <div
                key={exp.id}
                onClick={() => setSelectedReceipt(exp)}
                className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 transition-all ${
                  isHighlighted
                    ? "border-violet-400 bg-violet-50/40 ring-2 ring-violet-500/40"
                    : "border-slate-200/80 bg-slate-50/70 hover:border-violet-300 hover:bg-white hover:shadow-xs"
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-200 bg-violet-50 text-violet-700">
                    <Receipt className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-900">
                        {exp.merchant_or_title}
                      </span>
                      <span className="rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-violet-700">
                        {exp.category}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Paid by{" "}
                      <strong className="text-slate-700">
                        {exp.paid_by_name}
                      </strong>{" "}
                      · Split {exp.split_between.length} ways (₹
                      <span className="tabular-nums">{perShare.toFixed(0)}</span>
                      /person)
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {exp.currency} {exp.total_amount.toLocaleString("en-IN")}
                  </p>
                  {exp.line_items.length > 0 && (
                    <span className="text-[10px] font-medium text-violet-600">
                      {exp.line_items.length} items · View receipt
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {selectedReceipt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          onClick={() => setSelectedReceipt(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h4 className="text-base font-semibold text-slate-900">
                {selectedReceipt.merchant_or_title}
              </h4>
              <button
                onClick={() => setSelectedReceipt(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {selectedReceipt.receipt_image_url && (
              <img
                src={selectedReceipt.receipt_image_url}
                alt="Receipt"
                className="mb-4 max-h-48 w-full rounded-xl border border-slate-200 bg-slate-50 object-contain"
              />
            )}
            {selectedReceipt.line_items.length > 0 ? (
              <div className="mb-4 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                {selectedReceipt.line_items.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex justify-between text-slate-700"
                  >
                    <span>{item.name}</span>
                    <span className="font-mono tabular-nums">
                      ₹{item.price.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mb-4 text-xs text-slate-500">
                No itemized line items attached.
              </p>
            )}
            <div className="space-y-1.5 border-t border-slate-200 pt-3 text-xs">
              {selectedReceipt.split_between.map((s) => (
                <div
                  key={s.member_id}
                  className="flex justify-between text-slate-500"
                >
                  <span>{s.member_name}</span>
                  <span className="font-mono font-medium tabular-nums text-slate-800">
                    ₹{s.share_amount.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

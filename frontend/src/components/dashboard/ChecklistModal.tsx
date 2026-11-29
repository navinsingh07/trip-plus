"use client";

import { useState } from "react";
import { Check, CheckSquare, Plus, X } from "lucide-react";
import { updateTripChecklist } from "@/lib/api";
import type { ChecklistItem, Trip } from "@/types/trip";

interface ChecklistModalProps {
  trip: Trip | null;
  open: boolean;
  onClose: () => void;
  onUpdated: (updated: Trip) => void;
}

export function ChecklistModal({
  trip,
  open,
  onClose,
  onUpdated,
}: ChecklistModalProps) {
  const [newItemText, setNewItemText] = useState("");
  const [saving, setSaving] = useState(false);

  if (!open || !trip) return null;

  const items: ChecklistItem[] = trip.checklist_items || [];

  async function saveItems(next: ChecklistItem[]) {
    if (!trip) return;
    setSaving(true);
    try {
      const updated = await updateTripChecklist(trip.id, next);
      onUpdated(updated);
    } finally {
      setSaving(false);
    }
  }

  function handleToggle(id: string) {
    const next = items.map((item) =>
      item.id === id ? { ...item, done: !item.done } : item
    );
    void saveItems(next);
  }

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const label = newItemText.trim();
    if (!label) return;
    const next: ChecklistItem[] = [
      ...items,
      { id: `chk-${Date.now()}`, label, done: false },
    ];
    setNewItemText("");
    void saveItems(next);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckSquare className="h-5 w-5 text-violet-600" />
            <h3 className="text-base font-semibold text-slate-900">
              Trip Checklist — {trip.title}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-72 space-y-2 overflow-y-auto">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleToggle(item.id)}
              className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
                item.done
                  ? "border-emerald-200 bg-emerald-50/50 text-slate-500 line-through"
                  : "border-slate-200 bg-slate-50/70 text-slate-800 hover:border-violet-300"
              }`}
            >
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                  item.done
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-slate-300 bg-white"
                }`}
              >
                {item.done && <Check className="h-3 w-3" />}
              </span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <form onSubmit={handleAdd} className="mt-4 flex gap-2">
          <input
            type="text"
            value={newItemText}
            onChange={(e) => setNewItemText(e.target.value)}
            placeholder="Add packing item (e.g., Rain Jacket)..."
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={saving || !newItemText.trim()}
            className="inline-flex items-center gap-1 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </form>
      </div>
    </div>
  );
}

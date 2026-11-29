"use client";

import { useState } from "react";
import { Check, Copy, Link2, UserPlus, X } from "lucide-react";
import { addTripMember } from "@/lib/api";
import type { Trip, TripMember } from "@/types/trip";

interface InviteFriendsModalProps {
  trip: Trip | null;
  open: boolean;
  onClose: () => void;
  onMemberAdded: (member: TripMember) => void;
}

export function InviteFriendsModal({
  trip,
  open,
  onClose,
  onMemberAdded,
}: InviteFriendsModalProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open || !trip) return null;

  const inviteUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/join/${trip.invite_code}`
      : `/join/${trip.invite_code}`;

  async function copyLink() {
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!trip || !name.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const member = await addTripMember(trip.id, {
        name: name.trim(),
        email: email.trim() || undefined,
      });
      onMemberAdded(member);
      setName("");
      setEmail("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add friend.");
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
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-violet-600" />
            <h3 className="text-base font-semibold text-slate-900">
              Invite Friends to {trip.title}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-500">
            <Link2 className="h-3.5 w-3.5 text-violet-600" />
            1-Click Shareable Invite Link (No Google Login Needed)
          </p>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={inviteUrl}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700"
            />
            <button
              onClick={copyLink}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Copy
                </>
              )}
            </button>
          </div>
        </div>

        <form onSubmit={handleAdd} className="space-y-3">
          <p className="text-xs font-medium text-slate-600">
            Or quick-add a friend for instant expense splits:
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              required
              placeholder="Friend's name (e.g. Neha)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
            />
            <input
              type="email"
              placeholder="Email (optional)"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
            />
          </div>
          {error && <p className="text-xs text-rose-600">{error}</p>}
          <button
            type="submit"
            disabled={loading || !name.trim()}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 disabled:opacity-50"
          >
            {loading ? "Adding..." : "Add Friend to Trip"}
          </button>
        </form>

        <div className="mt-5 border-t border-slate-200 pt-4">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Current Trip Members ({(trip.members || []).length})
          </p>
          <div className="flex flex-wrap gap-2">
            {(trip.members || []).map((m) => (
              <span
                key={m.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: m.avatar_color }}
                />
                {m.name}
                {m.role === "OWNER" && (
                  <span className="text-[10px] font-medium text-violet-600">
                    · Owner
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

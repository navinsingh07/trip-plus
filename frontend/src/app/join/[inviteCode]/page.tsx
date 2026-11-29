"use client";

import { use, useState } from "react";
import { ArrowRight, UserPlus } from "lucide-react";
import { TripPlusLogo } from "@/components/shared/TripPlusLogo";
import { joinByInvite } from "@/lib/api";
import { useRouter } from "next/navigation";

export default function JoinInvitePage({
  params,
}: {
  params: Promise<{ inviteCode: string }>;
}) {
  const { inviteCode } = use(params);
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    setError(null);
    try {
      await joinByInvite(inviteCode, {
        name: name.trim(),
        email: email.trim() || undefined,
      });
      router.push("/dashboard");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Invalid or expired invite link."
      );
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FAFAFF] px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-6 shadow-md">
        <div className="mb-5 flex items-center gap-3">
          <TripPlusLogo size={38} showWordmark={false} />
          <div>
            <h1 className="text-base font-semibold text-slate-900">
              Join Trip<span className="text-violet-600">+</span> Group Workspace
            </h1>
            <p className="font-mono text-[11px] text-slate-500">
              Invite Code: {inviteCode}
            </p>
          </div>
        </div>

        <form onSubmit={handleJoin} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Your Name
            </label>
            <input
              type="text"
              required
              placeholder="e.g., Rohan"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Email (optional)
            </label>
            <input
              type="email"
              placeholder="rohan@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
            />
          </div>

          {error && <p className="text-xs text-rose-600">{error}</p>}

          <button
            type="submit"
            disabled={loading || !name.trim()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:opacity-50"
          >
            <UserPlus className="h-4 w-4" />
            {loading ? "Joining..." : "Join Trip Workspace"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </main>
  );
}

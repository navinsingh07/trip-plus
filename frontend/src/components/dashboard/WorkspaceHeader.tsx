"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  History,
  LogOut,
  MessageSquare,
  Plus,
  RefreshCw,
  User as UserIcon,
} from "lucide-react";
import { TripPlusLogo } from "@/components/shared/TripPlusLogo";
import type { UserSummary } from "@/types/trip";

interface WorkspaceHeaderProps {
  user: UserSummary | null;
  pastTripsCount: number;
  isOnline: boolean;
  syncing: boolean;
  chatOpen: boolean;
  onSync: () => void;
  onOpenPlan: () => void;
  onOpenPastTrips: () => void;
  onToggleChat: () => void;
}

function getUserInitials(user: UserSummary | null): string {
  const source = user?.name || user?.email || "";
  if (!source) return "";
  const parts = source.replace(/\(Demo\)/i, "").trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function WorkspaceHeader({
  user,
  pastTripsCount,
  isOnline,
  syncing,
  chatOpen,
  onSync,
  onOpenPlan,
  onOpenPastTrips,
  onToggleChat,
}: WorkspaceHeaderProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (!menuRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  function handleSignOut() {
    setMenuOpen(false);
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("trip_plus_trips_v1");
      window.localStorage.removeItem("trip_plus_meta_v1");
      window.localStorage.removeItem("trip_plus_user_id_v1");
    }
    router.push("/");
  }

  const initials = getUserInitials(user);
  const lastSyncedLabel = user?.last_synced_at
    ? new Date(user.last_synced_at).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Not synced yet";

  return (
    <header className="mb-6 flex w-full items-center justify-between gap-3 border-b border-slate-200/80 pb-4">
      {/* Left: Brand Only */}
      <Link href="/" className="shrink-0 transition hover:opacity-90">
        <TripPlusLogo size={36} />
      </Link>

      {/* Right: All Action Controls */}
      <div className="ml-auto flex items-center gap-2.5">
        <button
          onClick={onOpenPlan}
          disabled={!isOnline}
          className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-violet-700 disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          Create Plan
        </button>

        <button
          onClick={onToggleChat}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
            chatOpen
              ? "border-violet-200 bg-violet-50 text-violet-700"
              : "border-slate-200/80 bg-white text-slate-700 shadow-xs hover:border-violet-300"
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
          Chat
        </button>

        {/* Far Right: Profile Icon Button + right-0 aligned dropdown */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Open profile menu"
            title="Account, Past Trips & Gmail Sync"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-violet-200 bg-violet-50 text-xs font-semibold text-violet-700 shadow-xs transition hover:border-violet-400 hover:bg-violet-100"
          >
            {initials ? initials : <UserIcon className="h-4 w-4" />}
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-full z-50 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
              <div className="rounded-xl bg-slate-50/90 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-xs font-semibold text-slate-900">
                    {user?.name || "Trip+ Traveller"}
                  </p>
                  {user?.is_demo ? (
                    <span className="shrink-0 rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-violet-700">
                      Demo Mode
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-medium text-emerald-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      Connected
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-[11px] text-slate-500">
                  {user?.email || "Offline Cached Profile"}
                </p>
              </div>

              <div className="my-1.5 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    onOpenPastTrips();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-violet-50 hover:text-violet-700"
                >
                  <span className="flex items-center gap-2">
                    <History className="h-4 w-4 text-violet-600" />
                    Past Trips
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-slate-600">
                    {pastTripsCount}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!isOnline || syncing}
                  onClick={() => {
                    onSync();
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-violet-50 hover:text-violet-700 disabled:opacity-50"
                >
                  <span className="flex items-center gap-2">
                    <RefreshCw
                      className={`h-4 w-4 text-violet-600 ${
                        syncing ? "animate-spin" : ""
                      }`}
                    />
                    <span>{syncing ? "Syncing..." : "Sync Gmail"}</span>
                  </span>
                </button>
                <p className="px-3 pb-1 text-[10px] text-slate-400">
                  Last synced: {lastSyncedLabel}
                </p>
              </div>

              <div className="border-t border-slate-200/80 pt-1.5">
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                >
                  <LogOut className="h-4 w-4" />
                  {user?.is_demo ? "Exit Demo" : "Sign Out"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

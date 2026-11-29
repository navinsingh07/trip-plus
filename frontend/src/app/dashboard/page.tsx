"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  FileUp,
  MapPin,
  Plus,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import {
  fetchBalances,
  fetchChatMessages,
  fetchExpenses,
  fetchTrips,
  refreshTripSuggestions,
  seedDemoMode,
  syncGmail,
} from "@/lib/api";
import { readOfflineTrips, writeOfflineTrips } from "@/lib/offline-cache";
import type {
  BalancesResponse,
  ChatMessage,
  Expense,
  PlannedDaySlot,
  Trip,
  TripMember,
  UserSummary,
} from "@/types/trip";
import { GroupChatPanel } from "@/components/dashboard/GroupChatPanel";
import { IngestTicketModal } from "@/components/dashboard/IngestTicketModal";
import { InviteFriendsModal } from "@/components/dashboard/InviteFriendsModal";
import { PlanTripModal } from "@/components/dashboard/PlanTripModal";
import { ReviewStopsModal } from "@/components/dashboard/ReviewStopsModal";
import { UnifiedTimeline, type TripCardSection } from "@/components/dashboard/UnifiedTimeline";
import { WorkspaceHeader } from "@/components/dashboard/WorkspaceHeader";
import { OfflineBanner } from "@/components/shared/OfflineBanner";
import { TripPlusLogo } from "@/components/shared/TripPlusLogo";

export default function DashboardPage() {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"ITINERARY" | "PAST">("ITINERARY");
  const [activeSection, setActiveSection] = useState<TripCardSection>("PLAN");
  const [chatOpen, setChatOpen] = useState<boolean>(true);
  const [highlightedScheduleId, setHighlightedScheduleId] = useState<string | null>(
    null
  );

  const [user, setUser] = useState<UserSummary | null>(null);
  const [cachedAt, setCachedAt] = useState<string | undefined>(undefined);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [balances, setBalances] = useState<BalancesResponse | null>(null);

  const [highlightedBookingId, setHighlightedBookingId] = useState<string | null>(
    null
  );
  const [highlightedExpenseId, setHighlightedExpenseId] = useState<string | null>(
    null
  );
  const [ingestOpen, setIngestOpen] = useState<boolean>(false);
  const [inviteOpen, setInviteOpen] = useState<boolean>(false);
  const [planOpen, setPlanOpen] = useState<boolean>(false);
  const [reviewTrip, setReviewTrip] = useState<Trip | null>(null);
  const [reviewSuggestions, setReviewSuggestions] = useState<PlannedDaySlot[]>([]);
  const [refreshingSuggestions, setRefreshingSuggestions] = useState<boolean>(false);
  const [tripSwitcherOpen, setTripSwitcherOpen] = useState<boolean>(false);
  const switcherRef = useRef<HTMLDivElement>(null);
  const selectedTripIdRef = useRef<string | null>(selectedTripId);
  selectedTripIdRef.current = selectedTripId;

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (!switcherRef.current?.contains(e.target as Node)) {
        setTripSwitcherOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setTripSwitcherOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  const currentTrips = trips.filter((t) => t.status !== "PAST");
  const pastTrips = trips.filter((t) => t.status === "PAST");
  const visibleTripPool = activeTab === "PAST" ? pastTrips : currentTrips;
  const activeTrip =
    visibleTripPool.find((t) => String(t.id) === String(selectedTripId)) ||
    visibleTripPool[0] ||
    trips[0] ||
    null;

  async function refreshTripSideData(tripId: string) {
    if (!navigator.onLine) return;
    try {
      const [msgs, exps, bals] = await Promise.all([
        fetchChatMessages(tripId),
        fetchExpenses(tripId),
        fetchBalances(tripId),
      ]);
      setChatMessages(msgs);
      setExpenses(exps);
      setBalances(bals);
    } catch {
      // Offline or unauthenticated
    }
  }

  async function refreshFromServer(preferredTripId?: string) {
    try {
      const data = await fetchTrips();
      setTrips(data.trips);
      setUser(data.user);
      writeOfflineTrips(data.trips, data.user);
      setCachedAt(new Date().toISOString());
      setError(null);
      if (data.trips.length > 0) {
        const upcomingOrActive = data.trips.filter((t) => t.status !== "PAST");
        const defaultTrip = upcomingOrActive[0] || data.trips[0];
        const desiredId = preferredTripId ?? selectedTripIdRef.current;
        const matched = desiredId
          ? data.trips.find((t) => String(t.id) === String(desiredId))
          : undefined;
        const targetId = matched ? matched.id : defaultTrip.id;
        selectedTripIdRef.current = targetId;
        setSelectedTripId(targetId);
        await refreshTripSideData(targetId);
      }
    } catch (err) {
      if (navigator.onLine) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not load trips. Try Demo Mode or reconnect Gmail."
        );
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setIsOnline(navigator.onLine);
    const handleOnline = () => {
      setIsOnline(true);
      void refreshFromServer();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    const cached = readOfflineTrips();
    if (cached.trips.length > 0 && cached.meta) {
      setTrips(cached.trips);
      setUser(cached.meta.user);
      setCachedAt(cached.meta.cachedAt);
      setSelectedTripId(cached.trips[0].id);
      setLoading(false);
    }

    if (navigator.onLine) {
      void refreshFromServer();
    } else {
      setLoading(false);
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeTrip?.id && isOnline) {
      void refreshTripSideData(activeTrip.id);
    }
  }, [activeTrip?.id, isOnline]);

  async function handleSync() {
    setSyncing(true);
    setError(null);
    try {
      await syncGmail();
      await refreshFromServer();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync failed.");
    } finally {
      setSyncing(false);
    }
  }

  async function handleQuickDemoSeed() {
    setLoading(true);
    setError(null);
    try {
      await seedDemoMode();
      await refreshFromServer();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo seed failed.");
      setLoading(false);
    }
  }

  function handleMemberAdded(member: TripMember) {
    if (!activeTrip) return;
    setTrips((prev) =>
      prev.map((t) =>
        t.id === activeTrip.id ? { ...t, members: [...t.members, member] } : t
      )
    );
    void refreshTripSideData(activeTrip.id);
  }

  async function handleOpenSuggestions(targetTrip: Trip) {
    if (targetTrip.draft_suggestions && targetTrip.draft_suggestions.length > 0) {
      setReviewTrip(targetTrip);
      setReviewSuggestions(targetTrip.draft_suggestions);
      return;
    }
    setRefreshingSuggestions(true);
    try {
      const updated = await refreshTripSuggestions(targetTrip.id);
      setTrips((prev) => [
        updated,
        ...prev.filter((t) => String(t.id) !== String(updated.id)),
      ]);
      if (updated.draft_suggestions && updated.draft_suggestions.length > 0) {
        setReviewTrip(updated);
        setReviewSuggestions(updated.draft_suggestions);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load Trip+ suggestions."
      );
    } finally {
      setRefreshingSuggestions(false);
    }
  }

  function handleJumpToSchedule(scheduleId: string) {
    setActiveTab("ITINERARY");
    setActiveSection("PLAN");
    setHighlightedScheduleId(scheduleId);
    setTimeout(() => {
      document.getElementById(`schedule-${scheduleId}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 80);
  }

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 py-6 sm:px-6">
      <WorkspaceHeader
        user={user}
        pastTripsCount={pastTrips.length}
        isOnline={isOnline}
        syncing={syncing}
        chatOpen={chatOpen}
        onSync={handleSync}
        onOpenPlan={() => setPlanOpen(true)}
        onOpenPastTrips={() => {
          setActiveTab("PAST");
          if (pastTrips[0]) {
            setSelectedTripId(pastTrips[0].id);
          }
        }}
        onToggleChat={() => setChatOpen((o) => !o)}
      />

      {!isOnline && <OfflineBanner cachedAt={cachedAt} />}

      {error && trips.length === 0 && (
        <div className="mb-6 rounded-2xl border border-slate-200/80 bg-white p-6 text-center shadow-sm">
          <p className="text-sm text-slate-600">{error}</p>
          <div className="mt-4 flex justify-center gap-3">
            <button
              onClick={handleQuickDemoSeed}
              className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-700"
            >
              Load Demo Trips
            </button>
            <Link
              href="/"
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Back to Onboarding
            </Link>
          </div>
        </div>
      )}

      {loading && trips.length === 0 ? (
        <div className="grid gap-6 lg:grid-cols-[1fr_390px]">
          <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        </div>
      ) : activeTrip ? (
        <>
          {activeTab === "PAST" && (
            <div className="mb-4 flex items-center justify-between rounded-xl border border-violet-200 bg-violet-50/70 px-4 py-2.5">
              <div className="flex items-center gap-2.5">
                <button
                  onClick={() => {
                    setActiveTab("ITINERARY");
                    if (currentTrips[0]) {
                      setSelectedTripId(currentTrips[0].id);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-white px-3 py-1 text-xs font-semibold text-violet-700 shadow-xs transition hover:bg-violet-100"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to Active Trip
                </button>
                <span className="text-xs font-medium text-slate-700">
                  Viewing Past Trips ({pastTrips.length})
                </span>
              </div>
            </div>
          )}

          <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            {/* Active Trip Switcher Dropdown */}
            <div ref={switcherRef} className="relative">
              <button
                type="button"
                onClick={() => setTripSwitcherOpen((o) => !o)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 shadow-xs transition hover:border-violet-300"
              >
                <MapPin className="h-3.5 w-3.5 text-violet-600" />
                <span>{activeTrip.title}</span>
                {activeTrip.start_date && activeTrip.end_date && (
                  <span className="font-normal text-slate-500">
                    ·{" "}
                    {new Date(activeTrip.start_date).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                    })}{" "}
                    –{" "}
                    {new Date(activeTrip.end_date).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                )}
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {tripSwitcherOpen && (
                <div className="absolute left-0 top-full z-40 mt-1.5 w-72 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
                  <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {activeTab === "PAST" ? "Past Trips" : "Active & Upcoming Trips"}
                  </p>
                  <div className="max-h-60 space-y-0.5 overflow-y-auto">
                    {visibleTripPool.map((t) => {
                      const isSelected = t.id === activeTrip.id;
                      const range =
                        t.start_date && t.end_date
                          ? `${new Date(t.start_date).toLocaleDateString("en-IN", {
                              day: "numeric",
                              month: "short",
                            })} – ${new Date(t.end_date).toLocaleDateString("en-IN", {
                              day: "numeric",
                              month: "short",
                            })}`
                          : "Dates TBD";
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setSelectedTripId(t.id);
                            setTripSwitcherOpen(false);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition ${
                            isSelected
                              ? "bg-violet-50 text-violet-900"
                              : "text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold">{t.title}</p>
                            <p className="truncate text-[11px] text-slate-500">
                              {t.destination_city} · {range}
                            </p>
                          </div>
                          {isSelected && (
                            <Check className="h-3.5 w-3.5 shrink-0 text-violet-600" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-1 border-t border-slate-200/80 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setTripSwitcherOpen(false);
                        setPlanOpen(true);
                      }}
                      className="flex w-full items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-violet-600 transition hover:bg-violet-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Create New Trip
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div
            className={`grid gap-6 ${
              chatOpen ? "lg:grid-cols-[1fr_390px]" : "grid-cols-1"
            }`}
          >
            <div>
              {activeTab === "PAST" && pastTrips.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
                  No past trips yet. Completed trips will appear here
                  automatically.
                </div>
              ) : (
                <UnifiedTimeline
                  trip={activeTrip}
                  isOnline={isOnline}
                  totalSpend={balances?.total_trip_spend ?? 0}
                  activeSection={activeSection}
                  onSectionChange={(sec) => {
                    if (sec !== "BOOKINGS" && sec !== "DOCS") {
                      setHighlightedBookingId(null);
                    }
                    setActiveSection(sec);
                  }}
                  highlightedScheduleId={highlightedScheduleId}
                  highlightedBookingId={highlightedBookingId}
                  highlightedExpenseId={highlightedExpenseId}
                  onOpenGatePass={(booking) => {
                    setHighlightedBookingId(booking.id);
                    setActiveSection("BOOKINGS");
                  }}
                  onOpenInvite={() => setInviteOpen(true)}
                  onOpenIngest={() => setIngestOpen(true)}
                  onSyncGmail={handleSync}
                  syncing={syncing}
                  onMemberDocUploaded={() => refreshFromServer(activeTrip.id)}
                  onReviewSuggestions={() => void handleOpenSuggestions(activeTrip)}
                  refreshingSuggestions={refreshingSuggestions}
                  expenses={expenses}
                  balances={balances}
                  onExpenseAdded={() => refreshTripSideData(activeTrip.id)}
                  onTripUpdated={async (updated) => {
                    setTrips((prev) =>
                      prev.map((t) => (t.id === updated.id ? updated : t))
                    );
                    await refreshFromServer();
                  }}
                  onTripDeleted={async (deletedId) => {
                    setTrips((prev) => prev.filter((t) => t.id !== deletedId));
                    setSelectedTripId(null);
                    await refreshFromServer();
                  }}
                />
              )}
            </div>

            {chatOpen && (
              <GroupChatPanel
                trip={activeTrip}
                messages={chatMessages}
                onMessagesChange={setChatMessages}
                onAgentActionCompleted={refreshFromServer}
                onJumpToSchedule={handleJumpToSchedule}
                onJumpToExpenses={() => {
                  setActiveTab("ITINERARY");
                  setActiveSection("EXPENSES");
                }}
                onExpensesSynced={(nextExpenses, nextBalances, addedExpenseId) => {
                  setExpenses(nextExpenses);
                  if (nextBalances) {
                    setBalances(nextBalances);
                  }
                  if (addedExpenseId) {
                    setHighlightedExpenseId(addedExpenseId);
                    setTimeout(() => setHighlightedExpenseId(null), 1600);
                  }
                }}
              />
            )}
          </div>
        </>
      ) : (
        <div className="mx-auto mt-10 max-w-lg rounded-3xl border border-slate-200/80 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex w-fit justify-center">
            <TripPlusLogo size={56} showWordmark={false} />
          </div>
          <h2 className="text-lg font-semibold text-slate-900">
            No trips planned yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500">
            Create an AI-powered day-by-day trip plan in seconds, or upload a
            ticket PDF / sync your Gmail to build your workspace automatically.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setPlanOpen(true)}
              disabled={!isOnline}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-violet-700 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Create Trip Plan
            </button>
            <button
              type="button"
              onClick={() => setIngestOpen(true)}
              disabled={!isOnline}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 disabled:opacity-50"
            >
              <FileUp className="h-3.5 w-3.5 text-violet-600" />
              + Add Ticket
            </button>
            <button
              type="button"
              onClick={handleSync}
              disabled={!isOnline || syncing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-violet-600 ${syncing ? "animate-spin" : ""}`}
              />
              {syncing ? "Syncing..." : "Sync Gmail"}
            </button>
          </div>
        </div>
      )}

      <IngestTicketModal
        open={ingestOpen}
        onClose={() => setIngestOpen(false)}
        onSuccess={refreshFromServer}
      />
      <InviteFriendsModal
        trip={activeTrip}
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        onMemberAdded={handleMemberAdded}
      />
      <PlanTripModal
        open={planOpen}
        onClose={() => setPlanOpen(false)}
        onCreated={async (created) => {
          setTrips((prev) => [
            created,
            ...prev.filter((t) => String(t.id) !== String(created.id)),
          ]);
          selectedTripIdRef.current = created.id;
          setSelectedTripId(created.id);
          setActiveTab("ITINERARY");
          setActiveSection("PLAN");
          setHighlightedBookingId(null);
          await refreshFromServer(created.id);
          if (created.draft_suggestions && created.draft_suggestions.length > 0) {
            setReviewTrip(created);
            setReviewSuggestions(created.draft_suggestions);
          }
        }}
      />
      <ReviewStopsModal
        trip={reviewTrip}
        suggestions={reviewSuggestions}
        onClose={() => {
          if (reviewTrip) {
            selectedTripIdRef.current = reviewTrip.id;
            setSelectedTripId(reviewTrip.id);
            setActiveTab("ITINERARY");
            setActiveSection("PLAN");
          }
          setReviewTrip(null);
          setReviewSuggestions([]);
        }}
        onCommitted={async (updated) => {
          setTrips((prev) => [
            updated,
            ...prev.filter((t) => String(t.id) !== String(updated.id)),
          ]);
          selectedTripIdRef.current = updated.id;
          setSelectedTripId(updated.id);
          setActiveTab("ITINERARY");
          setActiveSection("PLAN");
          setReviewTrip(null);
          setReviewSuggestions([]);
          await refreshFromServer(updated.id);
        }}
      />
    </main>
  );
}

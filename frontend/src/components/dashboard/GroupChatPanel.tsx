"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  ImagePlus,
  Loader2,
  MapPin,
  Plus,
  Send,
  Sparkles,
  X,
  Youtube,
} from "lucide-react";
import { batchAddScheduleItems, sendChatMessage } from "@/lib/api";
import { TripPlusLogo } from "@/components/shared/TripPlusLogo";
import type {
  BalancesResponse,
  ChatMessage,
  ChatStructuredCard,
  ChatSuggestionCard,
  Expense,
  Trip,
  YouTubeSpot,
} from "@/types/trip";

interface GroupChatPanelProps {
  trip: Trip;
  messages: ChatMessage[];
  onMessagesChange: (next: ChatMessage[]) => void;
  onAgentActionCompleted: () => Promise<void>;
  onJumpToSchedule: (scheduleId: string) => void;
  onJumpToExpenses?: () => void;
  onExpensesSynced?: (
    expenses: Expense[],
    balances: BalancesResponse | null,
    addedExpenseId?: string
  ) => void;
}

export function GroupChatPanel({
  trip,
  messages,
  onMessagesChange,
  onAgentActionCompleted,
  onJumpToSchedule,
  onJumpToExpenses,
  onExpensesSynced,
}: GroupChatPanelProps) {
  const members = trip.members || [];
  const [input, setInput] = useState("");
  const [senderName, setSenderName] = useState(members[0]?.name || "You");
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [isYouTubeProcessing, setIsYouTubeProcessing] = useState(false);
  const [processingStatus, setProcessingStatus] = useState(
    "Trip+ is updating your trip..."
  );
  const [showMentions, setShowMentions] = useState(false);
  const [expandedCardId, setExpandedCardId] = useState<string | null>(null);
  const [addedCardKeys, setAddedCardKeys] = useState<Record<string, boolean>>({});
  const [addingCardKey, setAddingCardKey] = useState<string | null>(null);
  const [ytDayChoices, setYtDayChoices] = useState<Record<string, number>>({});
  const [ytSlotChoices, setYtSlotChoices] = useState<
    Record<string, "MORNING" | "AFTERNOON" | "EVENING">
  >({});
  const [ytAddedDays, setYtAddedDays] = useState<Record<string, number>>({});
  const [showMismatchSpots, setShowMismatchSpots] = useState<
    Record<string, boolean>
  >({});
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSenderName(members[0]?.name || "You");
  }, [trip.id, trip.members]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending]);

  function handleInputChange(val: string) {
    setInput(val);
    const lastWord = val.split(/\s/).pop() || "";
    setShowMentions(lastWord.startsWith("@"));
  }

  function insertMention(tag: string) {
    const parts = input.split(/(\s+)/);
    parts[parts.length - 1] = `${tag} `;
    setInput(parts.join(""));
    setShowMentions(false);
  }

  function handleImageFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImagePreview(reader.result);
        if (!input.toLowerCase().includes("@trip+")) {
          setInput((prev) =>
            prev ? `@trip+ ${prev}` : "@trip+ split this bill"
          );
        }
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
          handleImageFile(file);
          e.preventDefault();
          break;
        }
      }
    }
  }

  async function handleAddSuggestionCard(key: string, sCard: ChatSuggestionCard) {
    if (addedCardKeys[key] || addingCardKey === key) return;
    setAddingCardKey(key);
    const defaultTime =
      sCard.time_slot === "MORNING"
        ? "09:30 AM"
        : sCard.time_slot === "AFTERNOON"
        ? "01:30 PM"
        : sCard.time_slot === "EVENING"
        ? "05:30 PM"
        : "08:30 PM";
    try {
      await batchAddScheduleItems(trip.id, [
        {
          day_number: sCard.day_number,
          calendar_date: null,
          time_slot: sCard.time_slot,
          exact_time: defaultTime,
          type: sCard.type,
          title: sCard.title,
          city_or_area: trip.destination_city,
          location_address: sCard.subtitle || "",
          notes: sCard.price_or_meta || sCard.subtitle || "",
        },
      ]);
      setAddedCardKeys((prev) => ({ ...prev, [key]: true }));
      await onAgentActionCompleted();
    } finally {
      setAddingCardKey(null);
    }
  }

  async function handleAddYouTubeSpot(
    spotKey: string,
    spot: YouTubeSpot,
    chosenDay: number,
    chosenSlot: "MORNING" | "AFTERNOON" | "EVENING"
  ) {
    if (ytAddedDays[spotKey] || addingCardKey === spotKey) return;
    setAddingCardKey(spotKey);
    const defaultTime =
      chosenSlot === "MORNING"
        ? "09:30 AM"
        : chosenSlot === "AFTERNOON"
        ? "01:30 PM"
        : "05:30 PM";
    try {
      await batchAddScheduleItems(trip.id, [
        {
          day_number: chosenDay,
          calendar_date: null,
          time_slot: chosenSlot,
          exact_time: defaultTime,
          type: spot.type,
          title: spot.title,
          city_or_area: spot.city_or_area || trip.destination_city,
          location_address: spot.city_or_area || trip.destination_city,
          notes:
            [spot.why_recommended, spot.estimated_cost_note]
              .filter(Boolean)
              .join(" · ") || "",
        },
      ]);
      setYtAddedDays((prev) => ({ ...prev, [spotKey]: chosenDay }));
      const pillMsg: ChatMessage = {
        id: `sys-yt-${Date.now()}`,
        trip_id: trip.id,
        sender_name: "Trip+ AI",
        sender_type: "SYSTEM_EVENT",
        content: `Trip+ added ${spot.title} to Day ${chosenDay} (${chosenSlot})`,
        attachment_url: null,
        structured_card_json: JSON.stringify({
          type: "SCHEDULE_UPDATED",
          added_count: 1,
        }),
        created_at: new Date().toISOString(),
      };
      onMessagesChange([...messages, pillMsg]);
      await onAgentActionCompleted();
    } finally {
      setAddingCardKey(null);
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed && !imagePreview) return;

    const currentImage = imagePreview;
    const optimisticMsg: ChatMessage = {
      id: `opt-${Date.now()}`,
      trip_id: trip.id,
      sender_name: senderName,
      sender_type: "USER",
      content: trimmed || "Uploaded bill for @trip+",
      attachment_url: currentImage,
      structured_card_json: null,
      created_at: new Date().toISOString(),
      pending: true,
    };

    const nextList = [...messages, optimisticMsg];
    onMessagesChange(nextList);
    setInput("");
    setImagePreview(null);
    setShowMentions(false);

    const hasYouTubeUrl =
      /(?:youtube\.com\/(?:watch|shorts)|youtu\.be\/)/i.test(trimmed);
    const mentionsAgent =
      trimmed.toLowerCase().includes("@trip+") ||
      Boolean(currentImage) ||
      hasYouTubeUrl;
    if (mentionsAgent) {
      setIsYouTubeProcessing(hasYouTubeUrl);
      if (hasYouTubeUrl) {
        setProcessingStatus("Trip+ is watching your YouTube video...");
      } else if (currentImage) {
        setProcessingStatus("Trip+ is scanning your bill & calculating splits...");
      } else if (
        /(\$|₹|\brs\b|\binr\b|expense|paid|split|bill|cost)/i.test(trimmed)
      ) {
        setProcessingStatus(
          "Trip+ is logging your expense & updating Split Ledger..."
        );
      } else {
        setProcessingStatus("Trip+ is updating your trip...");
      }
      setSending(true);
    }

    try {
      const res = await sendChatMessage(trip.id, {
        sender_name: senderName,
        content: optimisticMsg.content,
        image_data_url: currentImage || undefined,
      });

      const finalized = nextList
        .filter((m) => m.id !== optimisticMsg.id)
        .concat(res.user_message);
      if (res.agent_message) {
        finalized.push(res.agent_message);
      }
      onMessagesChange(finalized);

      if (res.expenses && onExpensesSynced) {
        let addedId: string | undefined;
        if (res.agent_message?.structured_card_json) {
          try {
            const parsed = JSON.parse(
              res.agent_message.structured_card_json
            ) as ChatStructuredCard;
            addedId = parsed.expense?.id;
          } catch {
            addedId = undefined;
          }
        }
        onExpensesSynced(res.expenses, res.balances ?? null, addedId);
      }

      if (res.agent_message?.structured_card_json) {
        await onAgentActionCompleted();
      }
    } catch (err) {
      const errMsg: ChatMessage = {
        id: `err-${Date.now()}`,
        trip_id: trip.id,
        sender_name: "Trip+ AI",
        sender_type: "AI_AGENT",
        content:
          err instanceof Error
            ? `Trip+ couldn't process that right now: ${err.message}`
            : "Trip+ couldn't process that right now. Please try again.",
        attachment_url: null,
        structured_card_json: null,
        created_at: new Date().toISOString(),
      };
      onMessagesChange(
        nextList.filter((m) => m.id !== optimisticMsg.id).concat(errMsg)
      );
    } finally {
      setSending(false);
      setIsYouTubeProcessing(false);
    }
  }

  const mentionOptions = [
    { label: "@trip+", hint: "AI Trip Assistant (schedule or expense)" },
    ...members.map((m) => ({ label: `@${m.name}`, hint: m.role })),
  ];

  return (
    <aside className="flex h-[680px] flex-col rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Group Chat</h3>
            <p className="text-[11px] text-slate-500">
              Tag <code className="font-semibold text-violet-600">@trip+</code>{" "}
              to schedule or split expenses
            </p>
          </div>
        </div>

        <select
          value={senderName}
          onChange={(e) => setSenderName(e.target.value)}
          className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700"
          title="Send message as"
        >
          {members.map((m) => (
            <option key={m.id} value={m.name}>
              As {m.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/50 p-4">
        {messages.map((msg) => {
          const isAgent = msg.sender_type === "AI_AGENT";
          const isSystemEvent = msg.sender_type === "SYSTEM_EVENT";
          let card: ChatStructuredCard | null = null;
          if (msg.structured_card_json) {
            try {
              card = JSON.parse(msg.structured_card_json) as ChatStructuredCard;
            } catch {
              card = null;
            }
          }

          if (isSystemEvent) {
            const canViewExpense = card?.type === "EXPENSE_ADDED" && Boolean(onJumpToExpenses);
            const canViewSchedule =
              card?.type === "SCHEDULE_ADDED" || card?.type === "SCHEDULE_UPDATED";

            return (
              <div key={msg.id} className="flex justify-center py-0.5">
                <div className="inline-flex max-w-[92%] items-center gap-2 rounded-full border border-slate-200/80 bg-slate-100/90 px-3 py-1 text-[11px] font-medium text-slate-600">
                  <Sparkles className="h-3 w-3 shrink-0 text-violet-600" />
                  <span className="truncate">{msg.content}</span>
                  {(canViewExpense || canViewSchedule) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (canViewExpense && onJumpToExpenses) {
                          onJumpToExpenses();
                        } else {
                          onJumpToSchedule(card?.schedule_item?.id || "");
                        }
                      }}
                      className="shrink-0 font-semibold text-violet-600 hover:text-violet-700 hover:underline"
                    >
                      View
                    </button>
                  )}
                </div>
              </div>
            );
          }

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isAgent ? "items-start" : "items-end"}`}
            >
              <span className="mb-1 px-1 text-[10px] font-medium text-slate-500">
                {msg.sender_name}
              </span>
              <div
                className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-xs ${
                  isAgent
                    ? "border border-violet-200 bg-violet-50/90 text-slate-800"
                    : "border border-slate-200 bg-white text-slate-800"
                }`}
              >
                {msg.attachment_url && (
                  <img
                    src={msg.attachment_url}
                    alt="Attachment"
                    className="mb-2 max-h-36 rounded-xl border border-slate-200 object-cover"
                  />
                )}
                <p className="whitespace-pre-wrap">{msg.content}</p>

                {(card?.type === "SCHEDULE_ADDED" ||
                  card?.type === "SCHEDULE_UPDATED") && (
                  <div className="mt-2.5 rounded-xl border border-violet-200 bg-white p-3">
                    <p className="font-mono text-[10px] font-semibold uppercase text-violet-700">
                      {card.type === "SCHEDULE_UPDATED"
                        ? `DAY PLAN UPDATED · ${
                            [
                              card.removed_count
                                ? `${card.removed_count} removed`
                                : "",
                              card.updated_count
                                ? `${card.updated_count} updated`
                                : "",
                              card.added_count
                                ? `${card.added_count} added`
                                : "",
                            ]
                              .filter(Boolean)
                              .join(" · ") || "SYNCED"
                          }`
                        : `${card.schedule_item?.type || "ACTIVITY"} · ADDED TO SCHEDULE`}
                    </p>
                    {card.schedule_item && (
                      <>
                        <p className="mt-0.5 text-xs font-semibold text-slate-900">
                          {card.schedule_item.title}
                        </p>
                        <button
                          onClick={() =>
                            onJumpToSchedule(card!.schedule_item!.id)
                          }
                          className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-violet-600 hover:text-violet-700"
                        >
                          View in Day Plan <ArrowRight className="h-3 w-3" />
                        </button>
                      </>
                    )}
                  </div>
                )}

                {card?.type === "EXPENSE_ADDED" && card.expense && (
                  <div className="mt-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] font-semibold uppercase text-indigo-700">
                        EXPENSE SPLIT LOGGED
                      </span>
                      <span className="font-mono text-xs font-bold tabular-nums text-slate-900">
                        {card.expense.currency}{" "}
                        {card.expense.total_amount.toLocaleString("en-IN")}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-semibold text-slate-900">
                      {card.expense.merchant_or_title}
                    </p>
                    {card.expense.line_items.length > 0 && (
                      <button
                        onClick={() =>
                          setExpandedCardId(
                            expandedCardId === msg.id ? null : msg.id
                          )
                        }
                        className="mt-1.5 text-[11px] font-medium text-violet-600 hover:underline"
                      >
                        {expandedCardId === msg.id
                          ? "Hide itemized receipt"
                          : `Show ${card.expense.line_items.length} receipt items`}
                      </button>
                    )}
                    {expandedCardId === msg.id && (
                      <div className="mt-2 space-y-1 border-t border-indigo-200 pt-2 text-[11px] text-slate-700">
                        {card.expense.line_items.map((li, i) => (
                          <div key={i} className="flex justify-between">
                            <span>{li.name}</span>
                            <span className="font-mono tabular-nums">
                              ₹{li.price}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {card?.type === "SUGGESTIONS" && (
                  <div className="mt-2.5 space-y-2.5">
                    {card.cards && card.cards.length > 0 && (
                      <div className="flex gap-2.5 overflow-x-auto pb-1.5">
                        {card.cards.map((sCard, idx) => {
                          const cardKey = `${msg.id}-${idx}`;
                          const isAdded = Boolean(addedCardKeys[cardKey]);
                          const isAdding = addingCardKey === cardKey;
                          return (
                            <div
                              key={cardKey}
                              className="flex min-w-[205px] max-w-[225px] shrink-0 flex-col justify-between rounded-xl border border-violet-200 bg-white p-2.5 shadow-xs"
                            >
                              <div>
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="rounded-md bg-violet-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-violet-700">
                                    Day {sCard.day_number} · {sCard.time_slot}
                                  </span>
                                  <span className="font-mono text-[10px] uppercase text-slate-400">
                                    {sCard.type}
                                  </span>
                                </div>
                                <p className="mt-1.5 text-xs font-semibold text-slate-900">
                                  {sCard.title}
                                </p>
                                {sCard.subtitle && (
                                  <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
                                    {sCard.subtitle}
                                  </p>
                                )}
                                {sCard.price_or_meta && (
                                  <p className="mt-1 font-mono text-[11px] font-medium text-violet-700">
                                    {sCard.price_or_meta}
                                  </p>
                                )}
                              </div>
                              <button
                                type="button"
                                disabled={isAdded || isAdding}
                                onClick={() => handleAddSuggestionCard(cardKey, sCard)}
                                className={`mt-2.5 inline-flex w-full items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                                  isAdded
                                    ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                                    : "bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-60"
                                }`}
                              >
                                {isAdded ? (
                                  <>
                                    <Check className="h-3 w-3" />
                                    Added
                                  </>
                                ) : isAdding ? (
                                  "Adding..."
                                ) : (
                                  <>
                                    <Plus className="h-3 w-3" />
                                    Add to Day Plan
                                  </>
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {card.quick_chips && card.quick_chips.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {card.quick_chips.map((chip, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() =>
                              setInput(chip.toLowerCase().includes("@trip+") ? chip : `@trip+ ${chip}`)
                            }
                            className="rounded-full border border-violet-200 bg-white px-2.5 py-1 text-[11px] font-medium text-violet-700 transition hover:bg-violet-100"
                          >
                            {chip}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {card?.type === "YOUTUBE_EXTRACTION" && (
                  <div className="mt-2.5 space-y-2.5">
                    {card.is_relevant_to_trip === false && (
                      <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold">
                              Not relevant to your {trip.destination_city} trip
                            </p>
                            <p className="mt-0.5 text-[11px] text-amber-800">
                              {card.mismatch_reason ||
                                `This video features ${card.video_location || "another destination"}, which doesn't match your ${trip.destination_city} trip plan.`}
                            </p>
                            {card.spots && card.spots.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setShowMismatchSpots((prev) => ({
                                    ...prev,
                                    [msg.id]: !prev[msg.id],
                                  }))
                                }
                                className="mt-1.5 text-[11px] font-semibold text-amber-800 underline hover:text-amber-950"
                              >
                                {showMismatchSpots[msg.id]
                                  ? "Hide extracted places"
                                  : `Show extracted places anyway (${card.spots.length})`}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {(card.is_relevant_to_trip !== false ||
                      showMismatchSpots[msg.id]) &&
                      card.spots &&
                      card.spots.length > 0 && (
                        <div className="space-y-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                            <Youtube className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                            <span>
                              Found {card.spots.length} places from &apos;
                              {card.video_title || "YouTube video"}&apos;. Choose
                              which day &amp; time slot to add them to:
                            </span>
                          </div>

                          <div className="space-y-2">
                            {card.spots.map((spot, idx) => {
                              const spotKey = `${msg.id}-yt-${idx}`;
                              const maxDays = Math.max(1, trip.duration_days || 1);
                              const defaultDay = Math.min(
                                maxDays,
                                Math.max(1, spot.suggested_day || 1)
                              );
                              const chosenDay =
                                ytDayChoices[spotKey] ?? defaultDay;
                              const chosenSlot =
                                ytSlotChoices[spotKey] ??
                                spot.suggested_time_slot ??
                                "AFTERNOON";
                              const addedDay = ytAddedDays[spotKey];
                              const isAdding = addingCardKey === spotKey;

                              return (
                                <div
                                  key={spotKey}
                                  className="rounded-xl border border-violet-200 bg-white p-3 shadow-xs"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="rounded bg-violet-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-violet-700">
                                          {spot.type}
                                        </span>
                                        <span className="text-[11px] text-slate-500">
                                          {spot.city_or_area}
                                        </span>
                                      </div>
                                      <p className="mt-1 text-xs font-semibold text-slate-900">
                                        {spot.title}
                                      </p>
                                      {spot.why_recommended && (
                                        <p className="mt-0.5 text-[11px] text-slate-500">
                                          {spot.why_recommended}
                                          {spot.estimated_cost_note
                                            ? ` · ${spot.estimated_cost_note}`
                                            : ""}
                                        </p>
                                      )}
                                    </div>
                                    <a
                                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                                        `${spot.title}, ${spot.city_or_area || trip.destination_city}`
                                      )}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-700 hover:border-violet-300 hover:text-violet-700"
                                    >
                                      <MapPin className="h-3 w-3 text-violet-600" />
                                      Maps
                                    </a>
                                  </div>

                                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                    <select
                                      value={chosenDay}
                                      disabled={Boolean(addedDay)}
                                      onChange={(e) =>
                                        setYtDayChoices((prev) => ({
                                          ...prev,
                                          [spotKey]: Number(e.target.value),
                                        }))
                                      }
                                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-800 disabled:opacity-60"
                                    >
                                      {Array.from(
                                        { length: maxDays },
                                        (_, i) => i + 1
                                      ).map((d) => (
                                        <option key={d} value={d}>
                                          Day {d}
                                        </option>
                                      ))}
                                    </select>

                                    <select
                                      value={chosenSlot}
                                      disabled={Boolean(addedDay)}
                                      onChange={(e) =>
                                        setYtSlotChoices((prev) => ({
                                          ...prev,
                                          [spotKey]: e.target.value as
                                            | "MORNING"
                                            | "AFTERNOON"
                                            | "EVENING",
                                        }))
                                      }
                                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-800 disabled:opacity-60"
                                    >
                                      <option value="MORNING">Morning</option>
                                      <option value="AFTERNOON">Afternoon</option>
                                      <option value="EVENING">Evening</option>
                                    </select>

                                    <button
                                      type="button"
                                      disabled={Boolean(addedDay) || isAdding}
                                      onClick={() =>
                                        handleAddYouTubeSpot(
                                          spotKey,
                                          spot,
                                          chosenDay,
                                          chosenSlot
                                        )
                                      }
                                      className={`ml-auto inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                                        addedDay
                                          ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                                          : "bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-60"
                                      }`}
                                    >
                                      {addedDay ? (
                                        <>
                                          <Check className="h-3 w-3" />
                                          Added to Day {addedDay}
                                        </>
                                      ) : isAdding ? (
                                        "Adding..."
                                      ) : (
                                        <>
                                          <Plus className="h-3 w-3" />
                                          Add to Plan
                                        </>
                                      )}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {sending && isYouTubeProcessing ? (
          <div className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 to-indigo-50/70 p-3.5 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="relative flex h-9 w-9 shrink-0 items-center justify-center">
                <div className="absolute inset-0 animate-pulse rounded-full bg-violet-400/20 blur-xs" />
                <div
                  className="absolute inset-0 animate-spin rounded-full border-2 border-violet-200 border-t-violet-600"
                  style={{ animationDuration: "1.1s" }}
                />
                <TripPlusLogo size={22} showWordmark={false} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-violet-950">
                  Trip+ is watching your YouTube video...
                </p>
                <p className="mt-0.5 text-[11px] text-violet-700">
                  Checking destination match &amp; extracting places for{" "}
                  {trip.destination_city}
                </p>
              </div>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-violet-200/70">
              <div className="h-full w-2/3 animate-pulse rounded-full bg-gradient-to-r from-violet-500 to-indigo-500" />
            </div>
          </div>
        ) : sending ? (
          <div className="flex items-center gap-2.5 rounded-2xl border border-violet-200 bg-violet-50/90 px-3.5 py-2.5 text-xs font-medium text-violet-800 shadow-xs">
            <div className="relative flex h-7 w-7 shrink-0 items-center justify-center">
              <div
                className="absolute inset-0 animate-spin rounded-full border-2 border-violet-200 border-t-violet-600"
                style={{ animationDuration: "1.1s" }}
              />
              <TripPlusLogo size={18} showWordmark={false} />
            </div>
            <span className="flex-1">{processingStatus}</span>
            <span className="inline-flex items-center gap-0.5">
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-violet-500 [animation-delay:-0.2s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-violet-500 [animation-delay:-0.1s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-violet-500" />
            </span>
          </div>
        ) : null}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={handleSend}
        onPaste={handlePaste}
        className="relative border-t border-slate-200/80 p-3"
      >
        {showMentions && (
          <div className="absolute bottom-full left-3 right-3 mb-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
            {mentionOptions.map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => insertMention(opt.label)}
                className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs hover:bg-violet-50"
              >
                <span className="font-semibold text-violet-600">
                  {opt.label}
                </span>
                <span className="text-[11px] text-slate-500">{opt.hint}</span>
              </button>
            ))}
          </div>
        )}

        {imagePreview && (
          <div className="mb-2 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-2">
            <div className="flex items-center gap-2">
              <img
                src={imagePreview}
                alt="Bill preview"
                className="h-10 w-10 rounded-lg object-cover"
              />
              <span className="text-[11px] text-slate-600">
                Bill attached · Tag @trip+ to split
              </span>
            </div>
            <button
              type="button"
              onClick={() => setImagePreview(null)}
              className="rounded p-1 text-slate-400 hover:bg-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex items-center gap-2">
          <label
            className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-slate-500 transition hover:border-violet-300 hover:text-violet-600"
            title="Attach bill image (or Ctrl+V paste)"
          >
            <ImagePlus className="h-4 w-4" />
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleImageFile(file);
              }}
              className="hidden"
            />
          </label>
          <input
            type="text"
            value={input}
            onChange={(e) => handleInputChange(e.target.value)}
            placeholder="Message or @trip+ Food expense 4000..."
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || (!input.trim() && !imagePreview)}
            className="rounded-xl bg-violet-600 p-2.5 text-white shadow-xs transition hover:bg-violet-700 disabled:opacity-40"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </div>
      </form>
    </aside>
  );
}

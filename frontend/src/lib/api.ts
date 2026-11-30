import type {
  BalancesResponse,
  ChatMessage,
  ChecklistItem,
  DraftEmailResponse,
  Expense,
  PlannedDaySlot,
  SyncResponse,
  Trip,
  TripMember,
  TripsListResponse,
} from "@/types/trip";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000"
).replace(/\/+$/, "");

const USER_ID_STORAGE_KEY = "trip_plus_user_id_v1";

export function getStoredUserId(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(USER_ID_STORAGE_KEY);
}

export function setStoredUserId(userId: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(USER_ID_STORAGE_KEY, userId);
}

export function clearStoredUserId(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(USER_ID_STORAGE_KEY);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const storedUid = getStoredUserId();
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(storedUid ? { "X-User-Id": storedUid } : {}),
      ...(init?.headers || {}),
    },
    ...init,
  });

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(detail || `Request failed with ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function getGoogleLoginUrl(): Promise<string> {
  const data = await request<{ auth_url: string }>("/auth/google/login");
  return data.auth_url;
}

export async function seedDemoMode(): Promise<{
  user_id: string;
  email: string;
  trips_created: number;
  bookings_created: number;
}> {
  const data = await request<{
    user_id: string;
    email: string;
    trips_created: number;
    bookings_created: number;
  }>("/api/demo/seed", {
    method: "POST",
    body: JSON.stringify({ reset_existing: true }),
  });
  if (data.user_id) {
    setStoredUserId(data.user_id);
  }
  return data;
}

export async function syncGmail(): Promise<SyncResponse> {
  return request<SyncResponse>("/api/sync", { method: "POST" });
}

export async function fetchTrips(): Promise<TripsListResponse> {
  const data = await request<TripsListResponse>("/api/trips");
  if (data.user?.id) {
    setStoredUserId(data.user.id);
  }
  return data;
}

export async function draftBookingEmail(
  bookingId: string,
  payload: {
    scenario: "DELAYED_ARRIVAL" | "LATE_CHECKIN" | "CANCELLATION_INQUIRY";
    delay_minutes?: number;
    custom_note?: string;
  }
): Promise<DraftEmailResponse> {
  return request<DraftEmailResponse>(`/api/bookings/${bookingId}/draft-email`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function ingestTicket(payload: {
  raw_text?: string;
  pdf_base64?: string;
  filename?: string;
}): Promise<{
  status: string;
  action: string;
  operator: string | null;
  pnr: string | null;
  mode: string | null;
  trips_clustered: number;
}> {
  return request("/api/ingest", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function addTripMember(
  tripId: string,
  payload: { name: string; email?: string }
): Promise<TripMember> {
  return request<TripMember>(`/api/trips/${tripId}/members`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function joinByInvite(
  inviteCode: string,
  payload: { name: string; email?: string }
): Promise<{ trip_id: string; trip_title: string; member: TripMember }> {
  return request(`/api/join/${inviteCode}`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchChatMessages(tripId: string): Promise<ChatMessage[]> {
  return request<ChatMessage[]>(`/api/trips/${tripId}/chat`);
}

export async function sendChatMessage(
  tripId: string,
  payload: { sender_name: string; content: string; image_data_url?: string }
): Promise<{
  user_message: ChatMessage;
  agent_message: ChatMessage | null;
  expenses?: Expense[] | null;
  balances?: BalancesResponse | null;
}> {
  return request(`/api/trips/${tripId}/chat`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchExpenses(tripId: string): Promise<Expense[]> {
  return request<Expense[]>(`/api/trips/${tripId}/expenses`);
}

export async function scanExpenseBill(
  tripId: string,
  payload: { image_data_url: string; note?: string; paid_by_member_id?: string }
): Promise<Expense> {
  return request<Expense>(`/api/trips/${tripId}/expenses/scan`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchBalances(tripId: string): Promise<BalancesResponse> {
  return request<BalancesResponse>(`/api/trips/${tripId}/balances`);
}

export async function planNewTrip(payload: {
  origin_city: string;
  destination: string;
  is_international: boolean;
  start_date: string | null;
  duration_days: number;
  travel_vibe?: string;
  budget_tier: "VALUE" | "BALANCED" | "LUXURY";
}): Promise<Trip> {
  return request<Trip>("/api/trips/plan", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateTripDates(
  tripId: string,
  payload: {
    start_date: string;
    duration_days?: number;
    auto_sync_gmail: boolean;
  }
): Promise<Trip> {
  return request<Trip>(`/api/trips/${tripId}/dates`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteTrip(tripId: string): Promise<{ status: string; trip_id: string }> {
  return request(`/api/trips/${tripId}`, {
    method: "DELETE",
  });
}

export async function batchAddScheduleItems(
  tripId: string,
  items: PlannedDaySlot[]
): Promise<Trip> {
  return request<Trip>(`/api/trips/${tripId}/schedule/batch`, {
    method: "POST",
    body: JSON.stringify({ items }),
  });
}

export async function updateTripChecklist(
  tripId: string,
  items: ChecklistItem[]
): Promise<Trip> {
  return request<Trip>(`/api/trips/${tripId}/checklist`, {
    method: "PATCH",
    body: JSON.stringify({ items }),
  });
}

export async function uploadMemberIdDoc(
  tripId: string,
  memberId: string,
  payload: { id_doc_name: string; id_doc_type: string; id_doc_url: string }
): Promise<TripMember> {
  return request<TripMember>(
    `/api/trips/${tripId}/members/${memberId}/id-doc`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function refreshTripSuggestions(tripId: string): Promise<Trip> {
  return request<Trip>(`/api/trips/${tripId}/suggestions/refresh`, {
    method: "POST",
  });
}

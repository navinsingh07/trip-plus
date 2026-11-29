export type BookingMode =
  | "FLIGHT"
  | "BUS"
  | "TRAIN"
  | "HOTEL"
  | "EVENT_ACTIVITY"
  | "VISA"
  | "INSURANCE";
export type BookingStatus =
  | "CONFIRMED"
  | "CANCELLED"
  | "DELAYED"
  | "PENDING_BOOKING"
  | "ACTION_REQUIRED";
export type TripStatus = "DRAFT_UNDATED" | "UPCOMING" | "ACTIVE" | "PAST";
export type BudgetTier = "VALUE" | "BALANCED" | "LUXURY";
export type ScheduleItemType =
  | "FLIGHT"
  | "TREK"
  | "ACTIVITY"
  | "FOOD"
  | "TRANSIT"
  | "STAY";
export type ChatSenderType = "USER" | "AI_AGENT" | "SYSTEM_EVENT";

export interface UserSummary {
  id: string;
  email: string;
  name: string | null;
  is_demo: boolean;
  last_synced_at: string | null;
}

export interface Booking {
  id: string;
  trip_id: string | null;
  mode: BookingMode;
  status: BookingStatus;
  operator: string;
  pnr: string | null;
  booking_ref: string | null;
  origin: string | null;
  destination: string;
  boarding_point: string | null;
  departure_at: string;
  arrival_at: string | null;
  seat_or_room: string | null;
  gate_or_platform: string | null;
  amount: number | null;
  currency: string;
  emergency_helpline?: string | null;
  qr_payload: string;
}

export interface TripMember {
  id: string;
  trip_id: string;
  name: string;
  email: string | null;
  avatar_color: string;
  role: "OWNER" | "MEMBER";
  joined_at: string;
  id_doc_name?: string | null;
  id_doc_type?: string | null;
  id_doc_url?: string | null;
}

export interface ScheduleItem {
  id: string;
  trip_id: string;
  day_number?: number;
  calendar_date?: string | null;
  time_slot?: string;
  exact_time?: string | null;
  type: ScheduleItemType;
  title: string;
  city_or_area?: string | null;
  location: string | null;
  start_time_iso?: string;
  notes: string | null;
  source?: string;
  linked_booking_id?: string | null;
  added_by: string;
  votes_count: number;
}

export interface ExpenseSplitShare {
  member_id: string;
  member_name: string;
  share_amount: number;
}

export interface ExpenseLineItem {
  name: string;
  price: number;
}

export interface Expense {
  id: string;
  trip_id: string;
  booking_id: string | null;
  merchant_or_title: string;
  category: string;
  total_amount: number;
  currency: string;
  paid_by_member_id: string | null;
  paid_by_name: string;
  split_between: ExpenseSplitShare[];
  receipt_image_url: string | null;
  line_items: ExpenseLineItem[];
  created_at: string;
}

export interface PlannedDaySlot {
  day_number: number;
  calendar_date: string | null;
  time_slot: "MORNING" | "AFTERNOON" | "EVENING" | "NIGHT";
  exact_time: string;
  type: ScheduleItemType;
  title: string;
  city_or_area: string | null;
  location_address: string | null;
  notes: string | null;
}

export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface ChatSuggestionCard {
  type: "STAY" | "ACTIVITY" | "FOOD";
  title: string;
  subtitle?: string | null;
  price_or_meta?: string | null;
  day_number: number;
  time_slot: "MORNING" | "AFTERNOON" | "EVENING" | "NIGHT";
}

export interface YouTubeSpot {
  type: "ACTIVITY" | "FOOD" | "STAY" | "TREK";
  title: string;
  city_or_area: string;
  suggested_day: number;
  suggested_time_slot: "MORNING" | "AFTERNOON" | "EVENING";
  estimated_cost_note?: string;
  why_recommended?: string;
}

export interface ChatStructuredCard {
  type:
    | "EXPENSE_ADDED"
    | "SCHEDULE_ADDED"
    | "SCHEDULE_UPDATED"
    | "SUGGESTIONS"
    | "YOUTUBE_EXTRACTION";
  expense?: Expense;
  schedule_item?: ScheduleItem | null;
  added_count?: number;
  updated_count?: number;
  removed_count?: number;
  quick_chips?: string[];
  cards?: ChatSuggestionCard[];
  source_type?: "YOUTUBE_SHORT" | "YOUTUBE_VIDEO";
  video_title?: string;
  video_location?: string;
  is_relevant_to_trip?: boolean;
  mismatch_reason?: string;
  spots?: YouTubeSpot[];
}

export interface ChatMessage {
  id: string;
  trip_id: string;
  sender_name: string;
  sender_type: ChatSenderType;
  content: string;
  attachment_url: string | null;
  structured_card_json: string | null;
  created_at: string;
  pending?: boolean;
}

export interface MemberBalance {
  member_id: string;
  name: string;
  avatar_color: string;
  paid_total: number;
  owed_total: number;
  net_balance: number;
}

export interface SettlementInstruction {
  from_member_id: string;
  from_name: string;
  to_member_id: string;
  to_name: string;
  amount: number;
  currency: string;
}

export interface BalancesResponse {
  trip_id: string;
  total_trip_spend: number;
  currency: string;
  member_balances: MemberBalance[];
  settlements: SettlementInstruction[];
}

export interface Trip {
  id: string;
  title: string;
  origin_city?: string | null;
  destination_city: string;
  is_international?: boolean;
  start_date: string | null;
  end_date: string | null;
  duration_days?: number;
  travel_vibe?: string | null;
  budget_tier?: BudgetTier;
  estimated_budget_per_person?: string | null;
  status: TripStatus;
  missing_return_leg: boolean;
  missing_stay: boolean;
  invite_code: string;
  checklist_items?: ChecklistItem[];
  draft_suggestions?: PlannedDaySlot[];
  bookings: Booking[];
  members: TripMember[];
  schedule_items: ScheduleItem[];
}

export interface TripsListResponse {
  user: UserSummary;
  trips: Trip[];
}

export interface SyncResponse {
  status: string;
  emails_scanned: number;
  new_bookings_extracted: number;
  cancellations_matched: number;
  trips_clustered: number;
  last_synced_at: string;
}

export interface DraftEmailResponse {
  booking_id: string;
  subject: string;
  body: string;
  recipient_hint: string;
}

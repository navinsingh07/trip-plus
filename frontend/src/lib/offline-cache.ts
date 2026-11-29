import type { Trip, UserSummary } from "@/types/trip";

const TRIPS_KEY = "trip_plus_trips_v1";
const META_KEY = "trip_plus_meta_v1";

export interface CachedMeta {
  user: UserSummary;
  cachedAt: string;
}

export function readOfflineTrips(): { trips: Trip[]; meta: CachedMeta | null } {
  if (typeof window === "undefined") {
    return { trips: [], meta: null };
  }
  try {
    const rawTrips = window.localStorage.getItem(TRIPS_KEY);
    const rawMeta = window.localStorage.getItem(META_KEY);
    const parsedTrips = rawTrips ? (JSON.parse(rawTrips) as Trip[]) : [];
    const normalizedTrips = parsedTrips.map((t) => ({
      ...t,
      invite_code: t.invite_code || "",
      bookings: t.bookings || [],
      members: t.members || [],
      schedule_items: t.schedule_items || [],
    }));
    return {
      trips: normalizedTrips,
      meta: rawMeta ? (JSON.parse(rawMeta) as CachedMeta) : null,
    };
  } catch {
    return { trips: [], meta: null };
  }
}

export function writeOfflineTrips(trips: Trip[], user: UserSummary): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(TRIPS_KEY, JSON.stringify(trips));
    const meta: CachedMeta = {
      user,
      cachedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

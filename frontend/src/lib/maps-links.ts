import type { Booking } from "@/types/trip";

export function buildGoogleMapsLink(booking: Booking): string {
  const queryParts = [booking.boarding_point || booking.operator, booking.destination]
    .filter(Boolean)
    .join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(queryParts)}`;
}

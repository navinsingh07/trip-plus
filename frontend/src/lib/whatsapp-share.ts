import type { Trip } from "@/types/trip";

/**
 * Formats a privacy-safe itinerary summary for WhatsApp.
 * Intentionally strips PNRs, booking references, seat/room numbers, and amounts.
 */
export function buildWhatsAppShareUrl(trip: Trip): string {
  const dateRange =
    trip.start_date && trip.end_date
      ? `${new Date(trip.start_date).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
        })} – ${new Date(trip.end_date).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
        })}`
      : "Dates TBD";

  const lines: string[] = [
    `*${trip.title}* (${dateRange})`,
    `Destination: ${trip.destination_city}`,
    "",
  ];

  for (const b of trip.bookings) {
    const time = new Date(b.departure_at).toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
    if (b.mode === "HOTEL") {
      lines.push(`• Stay: ${b.operator} (Check-in ${time})`);
    } else {
      lines.push(
        `• ${b.mode}: ${b.origin || ""} → ${b.destination} via ${b.operator} (${time})`
      );
    }
  }

  lines.push("", "Shared via Trip+");
  return `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
}

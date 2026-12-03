// Booking helpers shared by server and client. The database (set_booking_status) is the authority
// on allowed transitions; this mirror only decides which buttons to show.
import type { StatusTone } from "@/components/ui/status-dot";

export type BookingStatus = "menunggu" | "dikonfirmasi" | "ditolak" | "selesai" | "batal";

export const BOOKING_STATUS: Record<BookingStatus, { label: string; tone: StatusTone }> = {
  menunggu: { label: "Menunggu", tone: "warn" },
  dikonfirmasi: { label: "Dikonfirmasi", tone: "ok" },
  selesai: { label: "Selesai", tone: "neutral" },
  ditolak: { label: "Ditolak", tone: "danger" },
  batal: { label: "Batal", tone: "danger" },
};

export const BOOKING_NEXT: Record<BookingStatus, BookingStatus[]> = {
  menunggu: ["dikonfirmasi", "ditolak", "batal"],
  dikonfirmasi: ["selesai", "batal"],
  selesai: [],
  ditolak: [],
  batal: [],
};

/** Booking can become a kasir transaction (checked again in link_booking_transaction). */
export function canConvert(status: BookingStatus, transactionId: string | null) {
  return !transactionId && status !== "ditolak" && status !== "batal";
}

/** "0812-3456 7890" / "+62812..." -> "https://wa.me/62812..." */
export function waLink(phone: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  return `https://wa.me/${digits}`;
}

/** wa.me link with a prefilled message. */
export function waMessageLink(phone: string, text: string) {
  return `${waLink(phone)}?text=${encodeURIComponent(text)}`;
}

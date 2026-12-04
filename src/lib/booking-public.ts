// Public booking helpers shared by the /booking page (client) and its Server Action.
// The database (create_booking) is the authority; these only build what the page shows.
import { TIME_ZONE } from "./format";

export type BookingConfig = {
  openTime: string; // "10:00"
  closeTime: string; // "22:00"
  slotMinutes: number;
  maxDaysAhead: number;
};

export type PublicService = {
  id: string;
  categoryId: string | null;
  name: string;
  description: string | null;
  price: number;
  flexible: boolean;
};

export type PublicCategory = { id: string; name: string };
export type PublicBarber = { id: string; name: string; photoPath: string | null };

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const toHHMM = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** "10:00:00" or "10:00" -> "10:00". */
export const hhmm = (t: string) => t.slice(0, 5);

/** Slot start times from open_time (inclusive) to close_time (exclusive). */
export function slotTimes(cfg: BookingConfig): string[] {
  const open = toMinutes(cfg.openTime);
  const close = toMinutes(cfg.closeTime);
  const step = cfg.slotMinutes > 0 ? cfg.slotMinutes : 30;
  const out: string[] = [];
  for (let t = open; t < close; t += step) out.push(toHHMM(t));
  return out;
}

/** "YYYY-MM-DD" + n days (calendar arithmetic, no time zone shift). */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Bookable dates: today .. today + maxDaysAhead. */
export function bookingDates(today: string, maxDaysAhead: number): string[] {
  return Array.from({ length: Math.max(0, maxDaysAhead) + 1 }, (_, i) => addDays(today, i));
}

/** Current time in Jakarta as "HH:MM". */
export function nowJakartaHHMM(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
}

/** Date chip label: { day: "Sen", date: "7 Des" }. */
export function dateChip(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  const day = new Intl.DateTimeFormat("id-ID", { weekday: "short", timeZone: "UTC" }).format(d);
  const dm = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "UTC" }).format(d);
  return { day, date: dm };
}

/** "Senin, 7 Desember 2026" for a date column. */
export function dateLong(date: string) {
  return new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

/** Indonesian WhatsApp numbers: digits, optional leading "+", 8-15 digits after removing spaces and dashes. */
export function normalizePhone(raw: string): string {
  return raw.replace(/[\s\-().]/g, "");
}
export const PHONE_RE = /^\+?[0-9]{8,15}$/;

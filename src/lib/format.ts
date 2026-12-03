// Formatting helpers. Timezone: Asia/Jakarta. Currency: Rupiah.

export const TIME_ZONE = "Asia/Jakarta";

const rupiahFormatter = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 0,
});

/** 60000 -> "Rp 60.000". Accepts numbers or numeric strings (Postgres numeric). */
export function formatRupiah(value: number | string | null | undefined): string {
  const n = typeof value === "string" ? Number(value) : (value ?? 0);
  if (!Number.isFinite(n)) return "Rp 0";
  const sign = n < 0 ? "-" : "";
  return `${sign}Rp ${rupiahFormatter.format(Math.abs(n))}`;
}

/** Compact form for big stat numbers: 12500000 -> "Rp 12,5 jt". */
export function formatRupiahShort(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  const fmt = (v: number) =>
    new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(v);
  if (abs >= 1_000_000_000) return `${sign}Rp ${fmt(abs / 1_000_000_000)} M`;
  if (abs >= 1_000_000) return `${sign}Rp ${fmt(abs / 1_000_000)} jt`;
  if (abs >= 1_000) return `${sign}Rp ${fmt(abs / 1_000)} rb`;
  return formatRupiah(value);
}

const qtyFormatter = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

/** Stock quantity: 1.5 -> "1,5". Accepts numeric strings (Postgres numeric). */
export function formatQty(value: number | string | null | undefined): string {
  const n = typeof value === "string" ? Number(value) : (value ?? 0);
  return Number.isFinite(n) ? qtyFormatter.format(n) : "0";
}

type DateInput = Date | string | number;

/** "3 Des 2026" */
export function formatDate(value: DateInput): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

/** "Kamis, 3 Desember 2026" */
export function formatDateLong(value: DateInput): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: TIME_ZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}

/** "3 Des 2026 14.30" */
export function formatDateTime(value: DateInput): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

/** "14.30" */
export function formatTime(value: DateInput): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

/** Today's date in Jakarta as "YYYY-MM-DD" (for date columns and filters). */
export function todayJakarta(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(now);
}

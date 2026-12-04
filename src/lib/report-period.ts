// Report period from URL search params. Client-safe (no server imports).
// All dates are "YYYY-MM-DD" calendar dates in Asia/Jakarta; date math is done in UTC on those dates.
import { isIsoDate } from "@/lib/barber-day";
import { todayJakarta } from "@/lib/format";

export const MAX_RANGE_DAYS = 366;

export const PERIOD_PRESETS = [
  { value: "bulan-ini", label: "Bulan ini" },
  { value: "bulan-lalu", label: "Bulan lalu" },
  { value: "bulan", label: "Pilih bulan" },
  { value: "rentang", label: "Rentang kustom" },
] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number]["value"];

export const BUSINESS_FILTERS = [
  { value: "semua", label: "Semua" },
  { value: "barber", label: "Barber" },
  { value: "kost", label: "Kost" },
] as const;
export type BusinessFilter = (typeof BUSINESS_FILTERS)[number]["value"];

export type ReportPeriod = {
  preset: PeriodPreset;
  from: string;
  to: string;
  /** "YYYY-MM" for the month presets. */
  month: string | null;
  usaha: BusinessFilter;
  label: string;
  /** Set when the URL asked for an invalid period; the period then falls back to this month. */
  error: string | null;
};

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(date: string, n: number) {
  const d = utc(date);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}

/** Inclusive number of days from `from` to `to`. */
export function daysInclusive(from: string, to: string) {
  return Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000) + 1;
}

export function monthBounds(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return { from: `${ym}-01`, to: iso(new Date(Date.UTC(y, m, 0))) };
}

export function shiftMonth(ym: string, n: number) {
  const [y, m] = ym.split("-").map(Number);
  return iso(new Date(Date.UTC(y, m - 1 + n, 1))).slice(0, 7);
}

const isMonth = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

/** "Desember 2026" */
export function monthLabel(ym: string) {
  return new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(utc(`${ym}-01`));
}

/** "Des" or "Des 26" for chart axes. */
export function shortMonthLabel(ym: string, withYear = false) {
  return new Intl.DateTimeFormat("id-ID", { month: "short", ...(withYear ? { year: "2-digit" } : {}), timeZone: "UTC" }).format(
    utc(`${ym}-01`),
  );
}

/** "3 Des 2026" for a calendar date. */
export function dateLabel(date: string) {
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(utc(date));
}

export function rangeLabel(from: string, to: string) {
  return from === to ? dateLabel(from) : `${dateLabel(from)} s.d. ${dateLabel(to)}`;
}

function build(preset: PeriodPreset, from: string, to: string, month: string | null, usaha: BusinessFilter, error: string | null): ReportPeriod {
  return { preset, from, to, month, usaha, error, label: month ? monthLabel(month) : rangeLabel(from, to) };
}

export function parsePeriod(sp: Params, today: string = todayJakarta()): ReportPeriod {
  const usahaRaw = one(sp.usaha);
  const usaha: BusinessFilter = BUSINESS_FILTERS.some((b) => b.value === usahaRaw) ? (usahaRaw as BusinessFilter) : "semua";
  const thisMonth = today.slice(0, 7);
  const fallback = (error: string | null) => {
    const b = monthBounds(thisMonth);
    return build("bulan-ini", b.from, b.to, thisMonth, usaha, error);
  };

  const preset = one(sp.periode) ?? "bulan-ini";
  if (preset === "bulan-ini") return fallback(null);
  if (preset === "bulan-lalu") {
    const ym = shiftMonth(thisMonth, -1);
    const b = monthBounds(ym);
    return build("bulan-lalu", b.from, b.to, ym, usaha, null);
  }
  if (preset === "bulan") {
    const ym = one(sp.bulan);
    if (!isMonth(ym)) return fallback("Bulan tidak valid. Menampilkan bulan ini.");
    const b = monthBounds(ym);
    return build("bulan", b.from, b.to, ym, usaha, null);
  }
  if (preset === "rentang") {
    const from = one(sp.dari);
    const to = one(sp.sampai);
    if (!isIsoDate(from) || !isIsoDate(to)) return fallback("Tanggal rentang tidak valid. Menampilkan bulan ini.");
    if (to < from) return fallback("Tanggal akhir lebih awal dari tanggal mulai. Menampilkan bulan ini.");
    if (daysInclusive(from, to) > MAX_RANGE_DAYS) return fallback(`Rentang maksimal ${MAX_RANGE_DAYS} hari. Menampilkan bulan ini.`);
    return build("rentang", from, to, null, usaha, null);
  }
  return fallback("Periode tidak dikenal. Menampilkan bulan ini.");
}

/** Search params that reproduce a period (for links, export URLs). */
export function periodQuery(p: Pick<ReportPeriod, "preset" | "from" | "to" | "month" | "usaha">, overrides: Record<string, string> = {}) {
  const q = new URLSearchParams();
  q.set("periode", p.preset);
  if (p.preset === "bulan" && p.month) q.set("bulan", p.month);
  if (p.preset === "rentang") {
    q.set("dari", p.from);
    q.set("sampai", p.to);
  }
  q.set("usaha", p.usaha);
  for (const [k, v] of Object.entries(overrides)) q.set(k, v);
  return q.toString();
}

export type SalaryPart = { month: string; days: number; daysInMonth: number };

/** Days of the range in each calendar month it touches (same rule as report_barbers' faktor_gaji). */
export function salaryParts(from: string, to: string): SalaryPart[] {
  const parts: SalaryPart[] = [];
  for (let ym = from.slice(0, 7); ym <= to.slice(0, 7); ym = shiftMonth(ym, 1)) {
    const b = monthBounds(ym);
    const start = from > b.from ? from : b.from;
    const end = to < b.to ? to : b.to;
    parts.push({ month: ym, days: daysInclusive(start, end), daysInMonth: daysInclusive(b.from, b.to) });
  }
  return parts;
}

/** "15/30 hari Nov 2026 + 31/31 hari Des 2026" */
export function salaryFactorText(parts: SalaryPart[]) {
  return parts.map((p) => `${p.days}/${p.daysInMonth} hari ${shortMonthLabel(p.month, false)} ${p.month.slice(0, 4)}`).join(" + ");
}

export const BUSINESS_LABEL = { barber: "Barber", kost: "Kost" } as const;

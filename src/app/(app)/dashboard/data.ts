import "server-only";
import { jakartaDayRange } from "@/lib/barber-day";
import type { BookingStatus } from "@/lib/booking";
import { todayJakarta } from "@/lib/format";
import type { RoomStatus } from "@/lib/kost";
import { shiftMonth } from "@/lib/report-period";
import { createClient } from "@/lib/supabase/server";

// Dashboard queries. Every query runs with the user's session, so RLS decides what each role sees:
// v_monthly_summary only returns kost rows to Admin Kost, v_low_stock is Super Admin only, etc.

const n = (v: unknown) => Number(v ?? 0);

export type MonthMoney = { pemasukan: number; pengeluaran: number; laba: number };
export type MonthlySummary = { months: string[]; barber: Map<string, MonthMoney>; kost: Map<string, MonthMoney> };

/** v_monthly_summary for the last `count` months, current month last. Months are "YYYY-MM". */
export async function loadMonthlySummary(count = 6): Promise<MonthlySummary> {
  const supabase = await createClient();
  const current = todayJakarta().slice(0, 7);
  const months = Array.from({ length: count }, (_, i) => shiftMonth(current, i - count + 1));
  const { data, error } = await supabase
    .from("v_monthly_summary")
    .select("business, month, pemasukan, pengeluaran, laba")
    .gte("month", `${months[0]}-01`);
  if (error) throw new Error("Gagal memuat ringkasan bulanan.");
  const out: MonthlySummary = { months, barber: new Map(), kost: new Map() };
  for (const r of data ?? []) {
    if (!r.business || !r.month) continue;
    out[r.business].set(r.month.slice(0, 7), { pemasukan: n(r.pemasukan), pengeluaran: n(r.pengeluaran), laba: n(r.laba) });
  }
  return out;
}

export const moneyOf = (s: MonthlySummary, b: "barber" | "kost", month: string): MonthMoney =>
  s[b].get(month) ?? { pemasukan: 0, pengeluaran: 0, laba: 0 };

export type RoomCounts = Record<RoomStatus, number> & { total: number };

export async function loadRoomCounts(): Promise<RoomCounts> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("rooms").select("status").eq("is_active", true);
  if (error) throw new Error("Gagal memuat data kamar.");
  const c: RoomCounts = { terisi: 0, kosong: 0, perbaikan: 0, total: 0 };
  for (const r of data ?? []) {
    c[r.status] += 1;
    c.total += 1;
  }
  return c;
}

export type UnpaidInvoice = { id: string; tenantName: string; roomNumber: string; dueDate: string; remaining: number; overdue: boolean; status: string };
export type UnpaidSummary = { count: number; overdue: number; remaining: number; top: UnpaidInvoice[] };

/** Open invoices (the set is small: only unpaid ones), most urgent first. */
export async function loadUnpaid(top = 5): Promise<UnpaidSummary> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("v_rent_invoices")
    .select("id, tenant_name, room_number, due_date, remaining_amount, is_overdue, status")
    .neq("status", "lunas")
    .order("due_date");
  if (error) throw new Error("Gagal memuat tagihan.");
  const rows = (data ?? []).map((r) => ({
    id: r.id!,
    tenantName: r.tenant_name ?? "-",
    roomNumber: r.room_number ?? "-",
    dueDate: r.due_date!,
    remaining: n(r.remaining_amount),
    overdue: !!r.is_overdue,
    status: r.status ?? "belum_bayar",
  }));
  return {
    count: rows.length,
    overdue: rows.filter((r) => r.overdue).length,
    remaining: rows.reduce((s, r) => s + r.remaining, 0),
    top: rows.slice(0, top),
  };
}

export type LowStock = { id: string; name: string; unit: string; quantity: number; min: number };

export async function loadLowStock(): Promise<LowStock[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("v_low_stock").select("id, name, unit, quantity, min_quantity").order("name");
  if (error) throw new Error("Gagal memuat stok menipis.");
  return (data ?? []).map((s) => ({ id: s.id!, name: s.name ?? "-", unit: s.unit ?? "", quantity: n(s.quantity), min: n(s.min_quantity) }));
}

export type TodayBooking = { id: string; customer: string; time: string; service: string; barber: string; status: BookingStatus };

/** Today's bookings. Barber names come from barbers_pick (no commission columns), for every role. */
export async function loadBookingsToday(): Promise<TodayBooking[]> {
  const supabase = await createClient();
  const [bookings, names] = await Promise.all([
    supabase
      .from("bookings")
      .select("id, customer_name, booking_time, status, barber_id, services(name)")
      .eq("booking_date", todayJakarta())
      .order("booking_time"),
    supabase.from("barbers_pick").select("id, name"),
  ]);
  if (bookings.error || names.error) throw new Error("Gagal memuat booking hari ini.");
  const barber = new Map((names.data ?? []).map((b) => [b.id, b.name ?? "-"]));
  return (bookings.data ?? []).map((b) => ({
    id: b.id,
    customer: b.customer_name,
    time: b.booking_time.slice(0, 5),
    service: (b.services as { name: string } | null)?.name ?? "-",
    barber: b.barber_id ? (barber.get(b.barber_id) ?? "-") : "Bebas",
    status: b.status,
  }));
}

/** Super Admin: today's barber income and transaction count (database aggregate). */
export async function loadBarberToday(): Promise<{ income: number; count: number }> {
  const supabase = await createClient();
  const today = todayJakarta();
  const { from, to } = jakartaDayRange(today);
  const [totals, count] = await Promise.all([
    supabase.rpc("report_totals", { p_from: today, p_to: today }),
    supabase.from("barber_transactions").select("id", { count: "exact", head: true }).gte("trx_at", from).lt("trx_at", to),
  ]);
  if (totals.error || count.error) throw new Error("Gagal memuat ringkasan hari ini.");
  const barber = (totals.data ?? []).find((r) => r.business === "barber");
  return { income: n(barber?.pemasukan), count: count.count ?? 0 };
}

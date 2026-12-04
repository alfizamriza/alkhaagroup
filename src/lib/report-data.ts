import "server-only";
import type { CommissionType } from "@/lib/barber";
import { daysInclusive, salaryParts, type ReportPeriod, type SalaryPart } from "@/lib/report-period";
import { createClient } from "@/lib/supabase/server";

// All aggregation happens in the database (report_* functions, Super Admin only, 42501 otherwise).
// This module only shapes the small aggregated results.

type Money = { pemasukan: number; pengeluaran: number; laba: number };
export type TrendPoint = { period: string; pemasukan: number; pengeluaran: number };
export type BarberReportRow = {
  barberId: string;
  name: string;
  isActive: boolean;
  commissionType: CommissionType;
  commissionValue: number;
  transactions: number;
  revenue: number;
  commission: number;
  salaryFactor: number;
  salary: number;
  total: number;
};
export type ServiceRow = { name: string; category: string; qty: number; revenue: number };
export type MethodRow = { business: "barber" | "kost"; name: string; count: number; amount: number };
export type RoomRow = { roomId: string; roomNumber: string; count: number; amount: number };
export type ExpenseCategoryRow = { business: "barber" | "kost"; name: string; count: number; amount: number };
export type Occupancy = { rooms: number; days: number; available: number; occupied: number; rate: number };
export type UnpaidRow = {
  id: string;
  tenantName: string;
  roomNumber: string;
  periodStart: string;
  dueDate: string;
  amount: number;
  remaining: number;
  overdue: boolean;
};

export type ReportData = {
  period: ReportPeriod;
  totals: { barber: Money; kost: Money; all: Money };
  grain: "day" | "month";
  trend: TrendPoint[];
  barbers: BarberReportRow[];
  salaryParts: SalaryPart[];
  services: ServiceRow[];
  methods: MethodRow[];
  rooms: RoomRow[];
  expenseCategories: ExpenseCategoryRow[];
  occupancy: Occupancy | null;
  unpaid: UnpaidRow[];
};

const n = (v: unknown) => Number(v ?? 0);
const zero = (): Money => ({ pemasukan: 0, pengeluaran: 0, laba: 0 });

export class ReportError extends Error {}

/** Day bars up to about two months, month bars beyond that. */
export function trendGrain(from: string, to: string): "day" | "month" {
  return daysInclusive(from, to) <= 62 ? "day" : "month";
}

export async function loadReport(period: ReportPeriod): Promise<ReportData> {
  const supabase = await createClient();
  const args = { p_from: period.from, p_to: period.to };
  const grain = trendGrain(period.from, period.to);
  const wantBarber = period.usaha !== "kost";
  const wantKost = period.usaha !== "barber";
  const skip = Promise.resolve({ data: [], error: null });

  const [totals, trend, barbers, services, methods, rooms, cats, occ, unpaid] = await Promise.all([
    supabase.rpc("report_totals", args),
    supabase.rpc("report_trend", { ...args, p_grain: grain }),
    wantBarber ? supabase.rpc("report_barbers", args) : skip,
    wantBarber ? supabase.rpc("report_services", args) : skip,
    supabase.rpc("report_payment_methods", args),
    wantKost ? supabase.rpc("report_kost_rooms", args) : skip,
    supabase.rpc("report_expense_categories", args),
    wantKost ? supabase.rpc("report_occupancy", args) : skip,
    wantKost
      ? supabase
          .from("v_rent_invoices")
          .select("id, tenant_name, room_number, period_start, due_date, amount, remaining_amount, is_overdue")
          .gt("remaining_amount", 0)
          .lte("due_date", period.to)
          .order("due_date")
          .limit(500)
      : skip,
  ]);
  const failed = [totals, trend, barbers, services, methods, rooms, cats, occ, unpaid].find((r) => r.error);
  if (failed?.error) {
    throw new ReportError(failed.error.code === "42501" ? "Laporan hanya untuk Super Admin." : "Gagal memuat laporan.");
  }

  const t = { barber: zero(), kost: zero(), all: zero() };
  for (const r of totals.data ?? []) {
    const m = { pemasukan: n(r.pemasukan), pengeluaran: n(r.pengeluaran), laba: n(r.laba) };
    t[r.business] = m;
  }
  const pick = (b: "barber" | "kost") => period.usaha === "semua" || period.usaha === b;
  for (const b of ["barber", "kost"] as const) {
    if (!pick(b)) continue;
    t.all.pemasukan += t[b].pemasukan;
    t.all.pengeluaran += t[b].pengeluaran;
    t.all.laba += t[b].laba;
  }

  const byPeriod = new Map<string, TrendPoint>();
  for (const r of trend.data ?? []) {
    const p = byPeriod.get(r.period) ?? { period: r.period, pemasukan: 0, pengeluaran: 0 };
    if (pick(r.business)) {
      p.pemasukan += n(r.pemasukan);
      p.pengeluaran += n(r.pengeluaran);
    }
    byPeriod.set(r.period, p);
  }

  type BarberRpc = {
    barber_id: string; barber_name: string; is_active: boolean; commission_type: CommissionType; commission_value: number;
    jumlah_transaksi: number; pendapatan: number; komisi: number; faktor_gaji: number; gaji_tetap: number; total: number;
  };
  type Agg = { business: "barber" | "kost"; jumlah: number; nominal: number };

  const o = occ.data?.[0] as { kamar: number; hari: number; hari_kamar_tersedia: number; hari_kamar_terisi: number; tingkat: number } | undefined;

  return {
    period,
    totals: t,
    grain,
    trend: [...byPeriod.values()],
    barbers: ((barbers.data ?? []) as BarberRpc[]).map((b) => ({
      barberId: b.barber_id,
      name: b.barber_name,
      isActive: b.is_active,
      commissionType: b.commission_type,
      commissionValue: n(b.commission_value),
      transactions: n(b.jumlah_transaksi),
      revenue: n(b.pendapatan),
      commission: n(b.komisi),
      salaryFactor: n(b.faktor_gaji),
      salary: n(b.gaji_tetap),
      total: n(b.total),
    })),
    salaryParts: salaryParts(period.from, period.to),
    services: ((services.data ?? []) as { service_name: string; category_name: string; qty: number; pendapatan: number }[]).map((s) => ({
      name: s.service_name,
      category: s.category_name,
      qty: n(s.qty),
      revenue: n(s.pendapatan),
    })),
    methods: ((methods.data ?? []) as (Agg & { method_name: string })[])
      .filter((m) => pick(m.business))
      .map((m) => ({ business: m.business, name: m.method_name, count: n(m.jumlah), amount: n(m.nominal) })),
    rooms: ((rooms.data ?? []) as { room_id: string; room_number: string; jumlah: number; nominal: number }[]).map((r) => ({
      roomId: r.room_id,
      roomNumber: r.room_number,
      count: n(r.jumlah),
      amount: n(r.nominal),
    })),
    expenseCategories: ((cats.data ?? []) as (Agg & { category_name: string })[])
      .filter((c) => pick(c.business))
      .map((c) => ({ business: c.business, name: c.category_name, count: n(c.jumlah), amount: n(c.nominal) })),
    occupancy: o
      ? { rooms: n(o.kamar), days: n(o.hari), available: n(o.hari_kamar_tersedia), occupied: n(o.hari_kamar_terisi), rate: n(o.tingkat) }
      : null,
    unpaid: ((unpaid.data ?? []) as {
      id: string; tenant_name: string; room_number: string; period_start: string; due_date: string; amount: number; remaining_amount: number; is_overdue: boolean;
    }[]).map((u) => ({
      id: u.id,
      tenantName: u.tenant_name,
      roomNumber: u.room_number,
      periodStart: u.period_start,
      dueDate: u.due_date,
      amount: n(u.amount),
      remaining: n(u.remaining_amount),
      overdue: u.is_overdue,
    })),
  };
}

/** Rows of v_barber_daily for one barber in the range (for the pay slip). */
export async function loadBarberDaily(barberId: string, from: string, to: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("v_barber_daily")
    .select("trx_date, jumlah_transaksi, pendapatan, komisi")
    .eq("barber_id", barberId)
    .gte("trx_date", from)
    .lte("trx_date", to)
    .order("trx_date");
  if (error) throw new ReportError("Gagal memuat rincian harian.");
  return (data ?? []).map((d) => ({ date: d.trx_date!, count: n(d.jumlah_transaksi), revenue: n(d.pendapatan), commission: n(d.komisi) }));
}

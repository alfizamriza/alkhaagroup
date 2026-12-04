import "server-only";
import { jakartaDayRange } from "@/lib/barber-day";
import { createClient } from "@/lib/supabase/server";

export type DayItem = {
  name: string;
  qty: number;
  price: number;
  commission?: number;
  /** Super Admin only (corrections): item id, current catalog price, flexible-price flag. */
  id?: string;
  catalogPrice?: number;
  flexible?: boolean;
};
export type DayTransaction = {
  id: string;
  trxAt: string;
  barberId: string;
  barberName: string;
  paymentName: string;
  customerName: string | null;
  total: number;
  items: DayItem[];
  proofPath?: string | null;
  cashierName?: string | null;
};
export type BarberRecap = { barberId: string; barberName: string; count: number; total: number; commission?: number };
export type DayRecap = { count: number; total: number; commission?: number; perBarber: BarberRecap[] };

/**
 * Transactions of one Jakarta day. RLS decides what is visible: the kasir only ever sees today.
 * withCommission=false never selects commission_amount (kasir screens show no commission).
 */
export async function loadDayTransactions(date: string, withCommission: boolean): Promise<DayTransaction[]> {
  const supabase = await createClient();
  const { from, to } = jakartaDayRange(date);
  const [names, trx] = await Promise.all([
    supabase.from("barbers_pick").select("id, name"),
    withCommission
      ? supabase
          .from("barber_transactions")
          .select(
            "id, trx_at, barber_id, customer_name, total, proof_path, payment_methods(name), profiles!barber_transactions_created_by_fkey(full_name), transaction_items(id, service_name, qty, price, commission_amount, services(price, is_flexible_price))",
          )
          .gte("trx_at", from)
          .lt("trx_at", to)
          .order("trx_at", { ascending: false })
      : supabase
          .from("barber_transactions")
          .select("id, trx_at, barber_id, customer_name, total, payment_methods(name), transaction_items(service_name, qty, price)")
          .gte("trx_at", from)
          .lt("trx_at", to)
          .order("trx_at", { ascending: false }),
  ]);
  if (names.error || trx.error) throw new Error("Gagal memuat transaksi.");
  const barberName = new Map((names.data ?? []).map((b) => [b.id, b.name ?? "-"]));

  return (trx.data ?? []).map((t) => {
    const row = t as typeof t & {
      proof_path?: string | null;
      profiles?: { full_name: string } | null;
      transaction_items: {
        id?: string;
        service_name: string | null;
        qty: number;
        price: number | null;
        commission_amount?: number;
        services?: { price: number; is_flexible_price: boolean } | null;
      }[];
    };
    return {
      id: row.id,
      trxAt: row.trx_at,
      barberId: row.barber_id,
      barberName: barberName.get(row.barber_id) ?? "-",
      paymentName: (row.payment_methods as { name: string } | null)?.name ?? "-",
      customerName: row.customer_name,
      total: Number(row.total),
      items: row.transaction_items.map((i) => ({
        name: i.service_name ?? "-",
        qty: i.qty,
        price: Number(i.price ?? 0),
        ...(withCommission
          ? {
              commission: Number(i.commission_amount ?? 0),
              id: i.id,
              catalogPrice: i.services ? Number(i.services.price) : undefined,
              flexible: !!i.services?.is_flexible_price,
            }
          : {}),
      })),
      ...(withCommission ? { proofPath: row.proof_path ?? null, cashierName: row.profiles?.full_name ?? null } : {}),
    };
  });
}

/** Daily recap computed from the loaded rows (database totals; nothing recalculated per item). */
export function recapOf(rows: DayTransaction[], withCommission: boolean): DayRecap {
  const per = new Map<string, BarberRecap>();
  let total = 0;
  let commission = 0;
  for (const t of rows) {
    const c = withCommission ? t.items.reduce((s, i) => s + (i.commission ?? 0), 0) : 0;
    total += t.total;
    commission += c;
    const r = per.get(t.barberId) ?? { barberId: t.barberId, barberName: t.barberName, count: 0, total: 0, ...(withCommission ? { commission: 0 } : {}) };
    r.count += 1;
    r.total += t.total;
    if (withCommission) r.commission = (r.commission ?? 0) + c;
    per.set(t.barberId, r);
  }
  return {
    count: rows.length,
    total,
    ...(withCommission ? { commission } : {}),
    perBarber: [...per.values()].sort((a, b) => b.total - a.total),
  };
}

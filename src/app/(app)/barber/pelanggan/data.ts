import "server-only";
import type { TemplateVars } from "@/lib/customer";
import { createClient } from "@/lib/supabase/server";

export type CustomerStats = {
  lastVisitAt: string | null;
  visitCount: number;
  totalSpent: number;
  favoriteService: string | null;
  lastBarber: string | null;
  daysSinceLastVisit: number | null;
  lastReminderAt: string | null;
};

const EMPTY: CustomerStats = {
  lastVisitAt: null,
  visitCount: 0,
  totalSpent: 0,
  favoriteService: null,
  lastBarber: null,
  daysSinceLastVisit: null,
  lastReminderAt: null,
};

/**
 * Stats of one customer through customer_list() (security definer, role-checked): kasir RLS only shows
 * today's transactions, so v_customer_stats cannot be read directly. The full number is unique, so the
 * search returns this customer; the id check guards the rest.
 */
export async function loadCustomerStats(id: string, phone: string): Promise<CustomerStats> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("customer_list", { p_search: phone, p_segment: "semua", p_limit: 5 });
  if (error) throw new Error("Gagal memuat statistik pelanggan.");
  const r = (data ?? []).find((x) => x.id === id);
  if (!r) return EMPTY;
  return {
    lastVisitAt: r.last_visit_at,
    visitCount: r.visit_count,
    totalSpent: Number(r.total_spent),
    favoriteService: r.favorite_service,
    lastBarber: r.last_barber,
    daysSinceLastVisit: r.days_since_last_visit,
    lastReminderAt: r.last_reminder_at,
  };
}

/** Values for {nama} {hari} {layanan} {barber}, with plain fallbacks when the customer has no visits. */
export function templateVars(name: string, s: CustomerStats): TemplateVars {
  return {
    nama: name,
    hari: s.daysSinceLastVisit === null ? "beberapa" : String(s.daysSinceLastVisit),
    layanan: s.favoriteService ?? "layanan",
    barber: s.lastBarber ?? "tukang cukur kami",
  };
}

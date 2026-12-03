import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { BarbersView } from "./barbers-view";
import { loadBarbers } from "./data";

export const metadata: Metadata = { title: "Tukang Cukur · Alkhaa Group" };

export default async function BarbersPage() {
  await requireRole("super_admin");
  const barbers = await loadBarbers();
  const supabase = await createClient();
  const { data: rows, error } = await supabase.from("barber_category_commissions").select("barber_id");
  if (error) throw new Error("Gagal memuat bagi hasil.");
  const overrides: Record<string, number> = {};
  for (const r of rows ?? []) overrides[r.barber_id] = (overrides[r.barber_id] ?? 0) + 1;
  return <BarbersView barbers={barbers} overrides={overrides} />;
}

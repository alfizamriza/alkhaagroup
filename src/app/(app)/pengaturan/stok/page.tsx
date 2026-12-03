import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { StockView, type StockItemRow } from "./stock-view";

export const metadata: Metadata = { title: "Stok Bahan · Alkhaa Group" };

export default async function StockPage() {
  await requireRole("super_admin");
  const supabase = await createClient();
  const [items, low] = await Promise.all([
    supabase.from("stock_items").select("id, name, unit, quantity, min_quantity, is_active").order("name"),
    supabase.from("v_low_stock").select("id"),
  ]);
  if (items.error || low.error) throw new Error("Gagal memuat stok.");
  const lowIds = new Set((low.data ?? []).map((r) => r.id).filter((x): x is string => !!x));
  const rows: StockItemRow[] = (items.data ?? []).map((i) => ({
    id: i.id,
    name: i.name,
    unit: i.unit,
    quantity: Number(i.quantity),
    minQuantity: Number(i.min_quantity),
    isActive: i.is_active,
    isLow: lowIds.has(i.id),
  }));
  return <StockView items={rows} />;
}

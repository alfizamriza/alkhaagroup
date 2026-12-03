import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { requireRole } from "@/lib/auth/session";
import { formatDateLong, todayJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { BarberTabs } from "../barber-tabs";
import { loadDayTransactions, recapOf } from "../day-data";
import { DayRecapCard, DayTransactionList } from "../day-view";
import { KasirView, type KasirCatalog } from "./kasir-view";

export const metadata: Metadata = { title: "Kasir · Alkhaa Group" };

export default async function KasirPage() {
  const profile = await requireRole("super_admin", "kasir_barber");
  const supabase = await createClient();
  const today = todayJakarta();
  const [barbers, cats, services, payments, todayRows] = await Promise.all([
    supabase.from("barbers_pick").select("id, name, photo_path, is_active").eq("is_active", true).order("name"),
    supabase.from("service_categories").select("id, name").order("sort_order").order("name"),
    supabase
      .from("services")
      .select("id, category_id, name, description, price, is_flexible_price, is_addon")
      .eq("is_active", true)
      .order("price"),
    supabase.from("payment_methods").select("id, name, requires_proof").eq("is_active", true).order("name"),
    loadDayTransactions(today, false),
  ]);
  if (barbers.error || cats.error || services.error || payments.error) throw new Error("Gagal memuat data kasir.");

  const svc = services.data ?? [];
  const catalog: KasirCatalog = {
    barbers: (barbers.data ?? []).map((b) => ({ id: b.id!, name: b.name ?? "-", photoPath: b.photo_path })),
    categories: (cats.data ?? []).filter((c) => svc.some((s) => s.category_id === c.id)),
    services: svc.map((s) => ({
      id: s.id,
      categoryId: s.category_id,
      name: s.name,
      description: s.description,
      price: Number(s.price),
      isFlexible: s.is_flexible_price,
      isAddon: s.is_addon,
    })),
    payments: (payments.data ?? []).map((p) => ({ id: p.id, name: p.name, requiresProof: p.requires_proof })),
  };

  return (
    <div className="flex flex-col gap-6">
      <BarberTabs role={profile.role} current="/barber/kasir" />
      <PageHeader title="Kasir" eyebrow={<span className="text-sm text-muted">{formatDateLong(new Date())}</span>} />
      <KasirView catalog={catalog} userId={profile.id} />
      <section className="flex flex-col gap-4" aria-labelledby="hari-ini">
        <h2 id="hari-ini" className="text-xl font-semibold">
          Transaksi hari ini
        </h2>
        <div className="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
          <DayRecapCard recap={recapOf(todayRows, false)} title="Rekap hari ini" />
          <DayTransactionList rows={todayRows} emptyText="Belum ada transaksi hari ini" />
        </div>
      </section>
    </div>
  );
}

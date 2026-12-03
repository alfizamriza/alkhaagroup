import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth/session";
import type { CommissionType } from "@/lib/barber";
import { createClient } from "@/lib/supabase/server";
import { loadBarbers } from "../data";
import { BarberDetail, type CategoryCommissionRow } from "./barber-detail";

export const metadata: Metadata = { title: "Detail Tukang Cukur · Alkhaa Group" };

/** Illustration only, mirrors the trigger formula for ONE item, qty 1. Never stored or used for transactions. */
function exampleCommission(type: CommissionType, value: number, price: number) {
  if (type === "persen") return Math.round(price * value) / 100;
  if (type === "nominal_per_layanan") return value;
  return 0;
}

export default async function BarberDetailPage({ params }: PageProps<"/pengaturan/tukang-cukur/[id]">) {
  await requireRole("super_admin");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [barber] = await loadBarbers(id);
  if (!barber) notFound();

  const supabase = await createClient();
  const [cats, overrides, services, media] = await Promise.all([
    supabase.from("service_categories").select("id, name, sort_order").order("sort_order").order("name"),
    supabase.from("barber_category_commissions").select("category_id, commission_type, commission_value").eq("barber_id", id),
    supabase.from("services").select("category_id, name, price").eq("is_active", true).order("price"),
    supabase.from("media_files").select("id, storage_path").eq("ref_table", "barbers").eq("ref_id", id).order("created_at"),
  ]);
  if (cats.error || overrides.error || services.error || media.error) throw new Error("Gagal memuat data tukang cukur.");

  const rows: CategoryCommissionRow[] = (cats.data ?? []).map((c) => {
    const o = overrides.data?.find((x) => x.category_id === c.id);
    const type = (o?.commission_type ?? barber.commissionType) as CommissionType;
    const value = o ? Number(o.commission_value) : barber.commissionValue;
    const sample = services.data?.find((s) => s.category_id === c.id);
    return {
      categoryId: c.id,
      categoryName: c.name,
      override: o ? { type: o.commission_type as CommissionType, value: Number(o.commission_value) } : null,
      effective: { type, value },
      example: sample
        ? { serviceName: sample.name, price: Number(sample.price), commission: exampleCommission(type, value, Number(sample.price)) }
        : null,
    };
  });

  return (
    <BarberDetail
      barber={barber}
      rows={rows}
      photos={(media.data ?? []).map((m) => ({ id: m.id, path: m.storage_path }))}
    />
  );
}

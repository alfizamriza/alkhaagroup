import { Scissors } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/master/back-link";
import { MasterView } from "@/components/master/master-view";
import { requireRole } from "@/lib/auth/session";
import { formatRupiah } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { saveService, toggleService } from "./actions";

export const metadata: Metadata = { title: "Layanan · Alkhaa Group" };

export default async function ServicesPage() {
  await requireRole("super_admin");
  const supabase = await createClient();
  const [cats, svcs] = await Promise.all([
    supabase.from("service_categories").select("id, name, sort_order").order("sort_order").order("name"),
    supabase
      .from("services")
      .select("id, category_id, name, description, price, is_flexible_price, is_addon, is_active")
      .order("name"),
  ]);
  if (cats.error || svcs.error) throw new Error("Gagal memuat layanan.");

  const categories = cats.data ?? [];
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const catOrder = new Map(categories.map((c, i) => [c.id, i]));
  const services = [...(svcs.data ?? [])].sort(
    (a, b) => (catOrder.get(a.category_id) ?? 0) - (catOrder.get(b.category_id) ?? 0) || a.name.localeCompare(b.name),
  );
  const options = categories.map((c) => ({ value: c.id, label: c.name }));

  return (
    <MasterView
      back={<BackLink href="/pengaturan" label="Pengaturan" />}
      title="Layanan"
      addLabel="Tambah Layanan"
      itemLabel="Layanan"
      emptyIcon={<Scissors className="size-6" aria-hidden />}
      filter={{ field: "category_id", options }}
      items={services.map((s) => ({
        id: s.id,
        title: s.name,
        subtitle: s.description ?? undefined,
        tags: [
          catName.get(s.category_id) ?? "-",
          ...(s.is_flexible_price ? ["Harga fleksibel"] : []),
          ...(s.is_addon ? ["Add-on"] : []),
        ],
        meta: s.is_flexible_price ? `mulai ${formatRupiah(s.price)}` : formatRupiah(s.price),
        isActive: s.is_active,
        values: {
          category_id: s.category_id,
          name: s.name,
          price: String(s.price),
          description: s.description ?? "",
          is_flexible_price: String(s.is_flexible_price),
          is_addon: String(s.is_addon),
        },
      }))}
      fields={[
        { name: "category_id", label: "Kategori", type: "select", options },
        { name: "name", label: "Nama layanan", type: "text", placeholder: "Contoh: TRJ Cut" },
        { name: "price", label: "Harga", type: "rupiah", hint: "Untuk harga fleksibel: harga awal, kasir boleh mengubah saat transaksi." },
        { name: "description", label: "Isi layanan (opsional)", type: "textarea", hint: "Contoh: Hair Cut, Wash, Styling" },
        { name: "is_flexible_price", label: "Harga fleksibel", type: "checkbox", hint: "Kasir boleh mengubah harga saat transaksi (mis. Hair Coloring)." },
        { name: "is_addon", label: "Add-on", type: "checkbox", hint: "Layanan tambahan; tidak tampil di booking publik." },
      ]}
      saveAction={saveService}
      toggleAction={toggleService}
    />
  );
}

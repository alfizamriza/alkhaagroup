import { FolderTree } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/master/back-link";
import { MasterView } from "@/components/master/master-view";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { deleteServiceCategory, saveServiceCategory } from "./actions";

export const metadata: Metadata = { title: "Kategori Layanan · Alkhaa Group" };

export default async function ServiceCategoriesPage() {
  await requireRole("super_admin");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("service_categories")
    .select("id, name, sort_order, services(count)")
    .order("sort_order")
    .order("name");
  if (error) throw new Error("Gagal memuat kategori layanan.");

  return (
    <MasterView
      back={<BackLink href="/pengaturan" label="Pengaturan" />}
      title="Kategori Layanan"
      addLabel="Tambah Kategori"
      itemLabel="Kategori layanan"
      emptyIcon={<FolderTree className="size-6" aria-hidden />}
      items={(data ?? []).map((c) => {
        const n = c.services?.[0]?.count ?? 0;
        return {
          id: c.id,
          title: c.name,
          subtitle: n ? `${n} layanan` : "Belum ada layanan",
          tags: [`Urutan ${c.sort_order}`],
          values: { name: c.name, sort_order: String(c.sort_order) },
        };
      })}
      fields={[
        { name: "name", label: "Nama kategori", type: "text", placeholder: "Contoh: Haircut" },
        { name: "sort_order", label: "Urutan tampil", type: "number", hint: "Angka kecil tampil lebih dulu." },
      ]}
      saveAction={saveServiceCategory}
      deleteAction={deleteServiceCategory}
      deleteWarning="Hanya bisa dihapus bila kategori tidak punya layanan. Pengaturan bagi hasil per kategori ini ikut terhapus."
    />
  );
}

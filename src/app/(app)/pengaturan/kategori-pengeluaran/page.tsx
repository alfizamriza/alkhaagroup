import { Receipt } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/master/back-link";
import { MasterView } from "@/components/master/master-view";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { saveExpenseCategory, toggleExpenseCategory } from "./actions";

export const metadata: Metadata = { title: "Kategori Pengeluaran · Alkhaa Group" };

const BUSINESS = [
  { value: "kost", label: "Kost" },
  { value: "barber", label: "Barber" },
];

export default async function ExpenseCategoriesPage() {
  await requireRole("super_admin");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("expense_categories")
    .select("id, business, name, is_active")
    .order("business")
    .order("name");
  if (error) throw new Error("Gagal memuat kategori pengeluaran.");

  return (
    <MasterView
      back={<BackLink href="/pengaturan" label="Pengaturan" />}
      title="Kategori Pengeluaran"
      addLabel="Tambah Kategori"
      itemLabel="Kategori"
      emptyIcon={<Receipt className="size-6" aria-hidden />}
      filter={{ field: "business", options: BUSINESS }}
      items={(data ?? []).map((c) => ({
        id: c.id,
        title: c.name,
        tags: [c.business === "kost" ? "Kost" : "Barber"],
        isActive: c.is_active,
        values: { name: c.name, business: c.business },
      }))}
      fields={[
        { name: "business", label: "Usaha", type: "select", options: BUSINESS },
        { name: "name", label: "Nama kategori", type: "text", placeholder: "Contoh: Listrik" },
      ]}
      saveAction={saveExpenseCategory}
      toggleAction={toggleExpenseCategory}
    />
  );
}

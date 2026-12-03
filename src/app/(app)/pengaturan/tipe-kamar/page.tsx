import { Layers } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/master/back-link";
import { MasterView } from "@/components/master/master-view";
import { requireRole } from "@/lib/auth/session";
import { formatRupiah } from "@/lib/format";
import { PERIOD_LABEL, PERIOD_OPTIONS } from "@/lib/kost";
import { createClient } from "@/lib/supabase/server";
import { saveRoomType, toggleRoomType } from "./actions";

export const metadata: Metadata = { title: "Tipe Kamar · Alkhaa Group" };

export default async function RoomTypesPage() {
  await requireRole("super_admin");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("room_types")
    .select("id, name, description, base_price, base_period, is_active")
    .order("name");
  if (error) throw new Error("Gagal memuat tipe kamar.");

  return (
    <MasterView
      back={<BackLink href="/pengaturan" label="Pengaturan" />}
      title="Tipe Kamar"
      addLabel="Tambah Tipe"
      itemLabel="Tipe kamar"
      emptyIcon={<Layers className="size-6" aria-hidden />}
      items={(data ?? []).map((t) => ({
        id: t.id,
        title: t.name,
        subtitle: t.description ?? undefined,
        tags: [PERIOD_LABEL[t.base_period]],
        meta: formatRupiah(t.base_price),
        isActive: t.is_active,
        values: {
          name: t.name,
          base_price: String(t.base_price),
          base_period: t.base_period,
          description: t.description ?? "",
        },
      }))}
      fields={[
        { name: "name", label: "Nama tipe", type: "text", placeholder: "Contoh: AC" },
        { name: "base_price", label: "Harga dasar", type: "rupiah", hint: "Dipakai sebagai harga awal saat membuat kamar." },
        { name: "base_period", label: "Periode harga", type: "select", options: PERIOD_OPTIONS },
        { name: "description", label: "Deskripsi (opsional)", type: "textarea" },
      ]}
      saveAction={saveRoomType}
      toggleAction={toggleRoomType}
    />
  );
}

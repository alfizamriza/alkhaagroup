import { Sofa } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/master/back-link";
import { MasterView } from "@/components/master/master-view";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { deleteFacility, saveFacility } from "./actions";

export const metadata: Metadata = { title: "Fasilitas · Alkhaa Group" };

export default async function FacilitiesPage() {
  await requireRole("super_admin");
  const supabase = await createClient();
  const { data, error } = await supabase.from("facilities").select("id, name, room_facilities(count)").order("name");
  if (error) throw new Error("Gagal memuat fasilitas.");

  return (
    <MasterView
      back={<BackLink href="/pengaturan" label="Pengaturan" />}
      title="Fasilitas"
      addLabel="Tambah Fasilitas"
      itemLabel="Fasilitas"
      emptyIcon={<Sofa className="size-6" aria-hidden />}
      items={(data ?? []).map((f) => {
        const used = f.room_facilities?.[0]?.count ?? 0;
        return {
          id: f.id,
          title: f.name,
          subtitle: used ? `Dipakai di ${used} kamar` : "Belum dipakai kamar",
          values: { name: f.name },
        };
      })}
      fields={[{ name: "name", label: "Nama fasilitas", type: "text", placeholder: "Contoh: Kipas angin" }]}
      saveAction={saveFacility}
      deleteAction={deleteFacility}
      deleteWarning="Fasilitas dihapus permanen dan dilepas dari semua kamar yang memakainya."
    />
  );
}

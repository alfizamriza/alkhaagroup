import type { Metadata } from "next";
import { Card, SectionTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PhotoUploader } from "@/components/ui/photo-uploader";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { BarberTabs } from "../barber-tabs";

export const metadata: Metadata = { title: "Galeri Barber · Alkhaa Group" };

/** Barbershop photos (public gallery bucket). Kasir and Super Admin upload; only Super Admin deletes. */
export default async function GalleryPage() {
  const profile = await requireRole("super_admin", "kasir_barber");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("media_files")
    .select("id, storage_path")
    .eq("ref_table", "barber_gallery")
    .order("created_at", { ascending: false });
  if (error) throw new Error("Gagal memuat galeri.");
  const canDelete = profile.role === "super_admin";

  return (
    <div className="flex flex-col gap-6">
      <BarberTabs role={profile.role} current="/barber/galeri" />
      <PageHeader title="Galeri Barber" />
      <Card>
        <SectionTitle subtitle={canDelete ? "Foto suasana dan hasil potongan" : "Foto suasana dan hasil potongan. Hapus foto hanya oleh Super Admin."}>
          Foto barbershop
        </SectionTitle>
        <PhotoUploader
          business="barber"
          refTable="barber_gallery"
          refId={null}
          photos={(data ?? []).map((m) => ({ id: m.id, path: m.storage_path }))}
          label="Galeri barber"
          canDelete={canDelete}
        />
      </Card>
    </div>
  );
}

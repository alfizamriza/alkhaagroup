import type { Metadata } from "next";
import { Card, SectionTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PhotoUploader } from "@/components/ui/photo-uploader";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { KostTabs } from "../kost-tabs";

export const metadata: Metadata = { title: "Galeri Kost · Alkhaa Group" };

/** Kost photos (public gallery bucket). Admin Kost and Super Admin upload; only Super Admin deletes. */
export default async function KostGalleryPage() {
  const profile = await requireRole("super_admin", "admin_kost");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("media_files")
    .select("id, storage_path")
    .eq("ref_table", "kost_gallery")
    .order("created_at", { ascending: false });
  if (error) throw new Error("Gagal memuat galeri.");
  const canDelete = profile.role === "super_admin";

  return (
    <div className="flex flex-col gap-6">
      <KostTabs current="/kost/galeri" />
      <PageHeader title="Galeri Kost" />
      <Card>
        <SectionTitle subtitle={canDelete ? "Foto bangunan, area bersama, dan lingkungan" : "Foto bangunan, area bersama, dan lingkungan. Hapus foto hanya oleh Super Admin."}>
          Foto kost
        </SectionTitle>
        <PhotoUploader
          business="kost"
          refTable="kost_gallery"
          refId={null}
          photos={(data ?? []).map((m) => ({ id: m.id, path: m.storage_path }))}
          label="Galeri kost"
          canDelete={canDelete}
        />
      </Card>
    </div>
  );
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/lib/action-state";
import type { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/session";
import { GALLERY_BUCKET, photoFolder } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";

// Photos live in the public "gallery" bucket; media_files stores the PATH.
// Allowlist of records that may have photos, who may manage them, limits, and pages to refresh.
// syncCover: copy the first photo path to a column on the record (barbers.photo_path is what
// public_barbers / barbers_pick read). Emptied when the last photo is deleted.
// standalone: not tied to a record (ref_id null), e.g. the barbershop gallery.
// deleteRoles: who may delete (defaults to roles).
type Target = {
  business: "kost" | "barber";
  roles: readonly Role[];
  deleteRoles?: readonly Role[];
  standalone?: boolean;
  max?: number;
  syncCover?: "photo_path";
  revalidate: (id: string) => string[];
};
const TARGETS = {
  rooms: {
    business: "kost",
    // Admin Kost may add room photos from /kost/kamar/[id]; only Super Admin deletes.
    roles: ["super_admin", "admin_kost"],
    deleteRoles: ["super_admin"],
    revalidate: (id: string) => [`/pengaturan/kamar`, `/pengaturan/kamar/${id}`, `/kost/kamar/${id}`],
  },
  barbers: {
    business: "barber",
    roles: ["super_admin"],
    max: 1,
    syncCover: "photo_path",
    revalidate: (id: string) => [`/pengaturan/tukang-cukur`, `/pengaturan/tukang-cukur/${id}`],
  },
  barber_gallery: {
    business: "barber",
    roles: ["super_admin", "kasir_barber"],
    deleteRoles: ["super_admin"],
    standalone: true,
    revalidate: () => ["/barber/galeri"],
  },
  kost_gallery: {
    business: "kost",
    roles: ["super_admin", "admin_kost"],
    deleteRoles: ["super_admin"],
    standalone: true,
    revalidate: () => ["/kost/galeri"],
  },
} as const satisfies Record<string, Target>;

async function syncCoverPath(
  supabase: Awaited<ReturnType<typeof createClient>>,
  refTable: PhotoTarget,
  refId: string,
) {
  const target: Target = TARGETS[refTable];
  if (!target.syncCover || refTable !== "barbers") return null;
  const { data: first } = await supabase
    .from("media_files")
    .select("storage_path")
    .eq("ref_table", refTable)
    .eq("ref_id", refId)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  const { error } = await supabase
    .from("barbers")
    .update({ photo_path: first?.storage_path ?? null })
    .eq("id", refId);
  return error;
}

export type PhotoTarget = keyof typeof TARGETS;

const addSchema = z.object({
  refTable: z.enum(Object.keys(TARGETS) as [PhotoTarget, ...PhotoTarget[]]),
  refId: z.uuid().nullable(),
  path: z.string().max(300),
});

export async function addPhoto(input: { refTable: PhotoTarget; refId: string | null; path: string }): Promise<ActionState> {
  const parsed = addSchema.safeParse(input);
  if (!parsed.success) return { message: "Data foto tidak valid." };
  const { refTable, refId, path } = parsed.data;
  const target: Target = TARGETS[refTable];
  await requireRole(...target.roles);
  // Standalone targets have no record; record targets need one.
  if (!!target.standalone !== (refId === null)) return { message: "Data foto tidak valid." };

  // Path must be inside the target folder: <business>/<table>/<id>/<uuid>.webp or <business>/gallery/<uuid>.webp
  const folder = photoFolder(target.business, refTable, refId);
  if (!new RegExp(`^${folder}/[0-9a-f-]{36}\\.webp$`).test(path)) {
    return { message: "Lokasi file foto tidak valid." };
  }

  const supabase = await createClient();
  if (refId && (refTable === "rooms" || refTable === "barbers")) {
    const { data: owner } = await supabase.from(refTable).select("id").eq("id", refId).maybeSingle();
    if (!owner) return { message: "Data tidak ditemukan." };
  }

  if (target.max && refId) {
    const { count } = await supabase
      .from("media_files")
      .select("id", { count: "exact", head: true })
      .eq("ref_table", refTable)
      .eq("ref_id", refId);
    if ((count ?? 0) >= target.max) {
      return { message: `Maksimal ${target.max} foto. Hapus foto lama dulu.` };
    }
  }

  const { error } = await supabase.from("media_files").insert({
    business: target.business,
    kind: "foto",
    ref_table: refTable,
    ref_id: refId,
    storage_path: path,
  });
  if (error) return { message: "Gagal menyimpan data foto." };

  const syncError = refId ? await syncCoverPath(supabase, refTable, refId) : null;
  target.revalidate(refId ?? "").forEach((p) => revalidatePath(p));
  if (syncError) return { ok: true, message: "Foto ditambahkan, tetapi foto profil gagal diperbarui." };
  return { ok: true, message: "Foto ditambahkan." };
}

export async function deletePhoto(input: { mediaId: string }): Promise<ActionState> {
  const mediaId = z.uuid().safeParse(input.mediaId);
  if (!mediaId.success) return { message: "Data foto tidak valid." };

  const supabase = await createClient();
  const { data: media } = await supabase
    .from("media_files")
    .select("id, ref_table, ref_id, storage_path")
    .eq("id", mediaId.data)
    .maybeSingle();
  if (!media || !media.ref_table || !(media.ref_table in TARGETS)) return { message: "Foto tidak ditemukan." };
  const target: Target = TARGETS[media.ref_table as PhotoTarget];
  await requireRole(...(target.deleteRoles ?? target.roles));

  // Delete the file first (as the logged-in user, RLS applies). Keep the row if the file stays.
  const { data: removed, error: rmError } = await supabase.storage
    .from(GALLERY_BUCKET)
    .remove([media.storage_path]);
  if (rmError || !removed?.length) return { message: "File foto gagal dihapus dari penyimpanan." };

  const { error } = await supabase.from("media_files").delete().eq("id", media.id);
  if (error) return { message: "File terhapus, tetapi data foto gagal dihapus." };

  if (media.ref_id) await syncCoverPath(supabase, media.ref_table as PhotoTarget, media.ref_id);
  target.revalidate(media.ref_id ?? "").forEach((p) => revalidatePath(p));
  return { ok: true, message: "Foto dihapus." };
}

/** Best-effort cleanup when the upload succeeded but recording it failed. */
export async function discardUpload(input: { refTable: PhotoTarget; refId: string | null; path: string }) {
  const parsed = addSchema.safeParse(input);
  if (!parsed.success) return;
  const target = TARGETS[parsed.data.refTable];
  await requireRole(...target.roles);
  const folder = photoFolder(target.business, parsed.data.refTable, parsed.data.refId);
  if (!parsed.data.path.startsWith(`${folder}/`)) return;
  const supabase = await createClient();
  await supabase.storage.from(GALLERY_BUCKET).remove([parsed.data.path]);
}

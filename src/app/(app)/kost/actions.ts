"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fieldErrorsOf, fields, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { isIsoDate } from "@/lib/barber-day";
import { TENANT_DOC_TYPES } from "@/lib/kost";
import { MEDIA_BUCKET, tenantDocsFolder } from "@/lib/storage";
import { todayJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

// Room status is set by trigger sync_room_status() (CLAUDE.md rule 7); never updated here.
// guard_tenant_write() rejects: moving rooms, re-activating, adding to a room that is not 'kosong'.

const isoDate = (label: string) => z.string().refine(isIsoDate, { error: `${label} tidak valid.` });

const tenantSchema = z
  .object({
    id: fields.uuid().optional(),
    room_id: fields.uuid("Kamar").optional(),
    full_name: fields.name("Nama penghuni", 80),
    phone: z
      .string()
      .trim()
      .refine((v) => v === "" || /^[0-9+\-\s]{8,20}$/.test(v), { error: "Nomor kontak tidak valid (8–20 digit)." })
      .transform((v) => (v === "" ? null : v)),
    start_date: isoDate("Tanggal mulai"),
    end_date: z
      .string()
      .refine((v) => v === "" || isIsoDate(v), { error: "Tanggal selesai tidak valid." })
      .transform((v) => (v === "" ? null : v)),
    deposit: fields.rupiahOrZero("Deposit"),
    notes: fields.optionalText(500),
  })
  .superRefine((v, ctx) => {
    if (v.end_date && v.end_date < v.start_date) {
      ctx.addIssue({ code: "custom", path: ["end_date"], message: "Tanggal selesai tidak boleh sebelum tanggal mulai." });
    }
  });

function dbMessage(error: { code?: string; message: string }, fallback: string) {
  if (error.code === "P0001") return `${error.message}.`;
  if (error.code === "23505") return "Kamar ini sudah punya penghuni aktif.";
  if (error.code === "42501") return "Anda tidak punya akses untuk perubahan ini.";
  return fallback;
}

function revalidateKost(roomId?: string | null, tenantId?: string | null) {
  revalidatePath("/kost");
  if (roomId) revalidatePath(`/kost/kamar/${roomId}`);
  if (tenantId) revalidatePath(`/kost/penghuni/${tenantId}`);
}

export async function saveTenant(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin", "admin_kost");
  const parsed = tenantSchema.safeParse({
    id: fd.get("id") || undefined,
    room_id: fd.get("room_id") || undefined,
    full_name: fd.get("full_name"),
    phone: fd.get("phone") ?? "",
    start_date: fd.get("start_date") ?? "",
    end_date: fd.get("end_date") ?? "",
    deposit: fd.get("deposit") ?? "",
    notes: fd.get("notes") ?? "",
  });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error) };
  const { id, room_id, ...row } = parsed.data;
  const supabase = await createClient();

  if (id) {
    // Edit: only active tenants; room and status never change here.
    const { data: current } = await supabase.from("tenants").select("room_id, status").eq("id", id).maybeSingle();
    if (!current) return { message: "Penghuni tidak ditemukan." };
    if (current.status !== "aktif") return { message: "Penghuni yang sudah selesai tidak bisa diubah." };
    const { error } = await supabase.from("tenants").update(row).eq("id", id);
    if (error) return { message: dbMessage(error, "Gagal menyimpan penghuni.") };
    revalidateKost(current.room_id, id);
    return { ok: true, message: "Data penghuni diperbarui." };
  }

  if (!room_id) return { message: "Kamar tidak valid." };
  const { data, error } = await supabase.from("tenants").insert({ ...row, room_id }).select("id").single();
  if (error) return { message: dbMessage(error, "Gagal menambah penghuni.") };
  revalidateKost(room_id, data.id);
  // The add form unmounts once the room has a tenant; the room page shows the success message from ?baru=1.
  redirect(`/kost/kamar/${room_id}?baru=1`);
}

const endSchema = z.object({ id: fields.uuid("Penghuni"), end_date: isoDate("Tanggal selesai") });

export async function endTenant(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin", "admin_kost");
  const parsed = endSchema.safeParse({ id: fd.get("id"), end_date: fd.get("end_date") ?? "" });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error) };
  const { id, end_date } = parsed.data;
  const supabase = await createClient();
  const { data: t } = await supabase.from("tenants").select("room_id, status, start_date, full_name").eq("id", id).maybeSingle();
  if (!t) return { message: "Penghuni tidak ditemukan." };
  if (t.status !== "aktif") return { message: "Penghuni ini sudah selesai." };
  if (end_date < t.start_date) return { fieldErrors: { end_date: "Tanggal selesai tidak boleh sebelum tanggal mulai." } };
  if (end_date > todayJakarta()) return { fieldErrors: { end_date: "Tanggal selesai tidak boleh di masa depan." } };

  const { error } = await supabase.from("tenants").update({ status: "selesai", end_date }).eq("id", id).eq("status", "aktif");
  if (error) return { message: dbMessage(error, "Gagal mengakhiri penghuni.") };
  revalidateKost(t.room_id, id);
  return { ok: true, message: `${t.full_name} diakhiri. Kamar kini kosong.` };
}

// ---------- Documents (private "media" bucket, kost/docs/<tenantId>/) ----------

const docSchema = z.object({
  tenantId: z.uuid(),
  path: z.string().max(300),
  docType: z.enum(TENANT_DOC_TYPES.map((t) => t.value) as [string, ...string[]]),
});

export async function addTenantDoc(input: { tenantId: string; path: string; docType: string }): Promise<ActionState> {
  await requireRole("super_admin", "admin_kost");
  const parsed = docSchema.safeParse(input);
  if (!parsed.success) return { message: "Data dokumen tidak valid." };
  const { tenantId, path, docType } = parsed.data;
  if (!new RegExp(`^${tenantDocsFolder(tenantId)}/[0-9a-f-]{36}\\.(webp|pdf)$`).test(path)) {
    return { message: "Lokasi file dokumen tidak valid." };
  }
  const supabase = await createClient();
  const { data: t } = await supabase.from("tenants").select("id, room_id").eq("id", tenantId).maybeSingle();
  if (!t) return { message: "Penghuni tidak ditemukan." };

  const label = TENANT_DOC_TYPES.find((d) => d.value === docType)!.label;
  const { error } = await supabase.from("media_files").insert({
    business: "kost",
    kind: docType === "foto" ? "foto" : "dokumen",
    ref_table: "tenants",
    ref_id: tenantId,
    storage_path: path,
    caption: label,
  });
  if (error) return { message: "File terunggah, tetapi data dokumen gagal disimpan." };
  revalidateKost(t.room_id, tenantId);
  return { ok: true, message: `${label} diunggah.` };
}

/** Super Admin only (privacy: wrong KTP uploads). Logged by trigger log_changes on media_files. */
export async function deleteTenantDoc(input: { mediaId: string }): Promise<ActionState> {
  await requireRole("super_admin");
  const id = z.uuid().safeParse(input.mediaId);
  if (!id.success) return { message: "Data dokumen tidak valid." };
  const supabase = await createClient();
  const { data: m } = await supabase
    .from("media_files")
    .select("id, ref_id, storage_path")
    .eq("id", id.data)
    .eq("ref_table", "tenants")
    .maybeSingle();
  if (!m) return { message: "Dokumen tidak ditemukan." };

  const { data: removed, error: rmErr } = await supabase.storage.from(MEDIA_BUCKET).remove([m.storage_path]);
  if (rmErr || !removed?.length) return { message: "File gagal dihapus dari penyimpanan." };
  const { error } = await supabase.from("media_files").delete().eq("id", m.id);
  if (error) return { message: "File terhapus, tetapi data dokumen gagal dihapus." };

  const { data: t } = m.ref_id ? await supabase.from("tenants").select("room_id").eq("id", m.ref_id).maybeSingle() : { data: null };
  revalidateKost(t?.room_id, m.ref_id);
  return { ok: true, message: "Dokumen dihapus." };
}

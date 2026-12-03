"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, isUniqueViolation, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

// service_categories has no is_active: rename/reorder; delete only when it has no services.
const PATH = "/pengaturan/kategori-layanan";
const schema = z.object({
  id: fields.uuid().optional(),
  name: fields.name("Nama kategori", 50),
  sort_order: fields.int("Urutan", 0, 999),
});

export async function saveServiceCategory(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const parsed = schema.safeParse({
    id: fd.get("id") || undefined,
    name: fd.get("name"),
    sort_order: fd.get("sort_order") || "0",
  });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error) };
  const { id, ...row } = parsed.data;

  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("service_categories").update(row).eq("id", id)
    : await supabase.from("service_categories").insert(row);
  if (isUniqueViolation(error)) return { fieldErrors: { name: "Nama sudah dipakai." } };
  if (error) return { message: "Gagal menyimpan kategori layanan." };

  revalidatePath(PATH);
  revalidatePath("/pengaturan/layanan");
  return { ok: true, message: id ? "Kategori layanan diperbarui." : "Kategori layanan ditambahkan." };
}

export async function deleteServiceCategory(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const id = fields.uuid().safeParse(fd.get("id"));
  if (!id.success) return { message: "Data tidak valid." };

  const supabase = await createClient();
  const { count } = await supabase
    .from("services")
    .select("id", { count: "exact", head: true })
    .eq("category_id", id.data);
  if ((count ?? 0) > 0) {
    return { message: `Kategori masih punya ${count} layanan. Pindahkan atau nonaktifkan layanannya dulu.` };
  }
  // FK on services also blocks the delete if a service was added meanwhile.
  const { data, error } = await supabase.from("service_categories").delete().eq("id", id.data).select("id");
  if (error || !data?.length) return { message: "Gagal menghapus kategori layanan." };

  revalidatePath(PATH);
  return { ok: true, message: "Kategori layanan dihapus." };
}

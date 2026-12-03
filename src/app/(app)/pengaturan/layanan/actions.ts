"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, isUniqueViolation, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

const PATH = "/pengaturan/layanan";
const schema = z.object({
  id: fields.uuid().optional(),
  category_id: fields.uuid("Kategori"),
  name: fields.name("Nama layanan", 80),
  price: fields.rupiah("Harga"),
  description: fields.optionalText(300),
  is_flexible_price: fields.checkbox(),
  is_addon: fields.checkbox(),
});

export async function saveService(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const parsed = schema.safeParse({
    id: fd.get("id") || undefined,
    category_id: fd.get("category_id"),
    name: fd.get("name"),
    price: fd.get("price") ?? "",
    description: fd.get("description") ?? "",
    is_flexible_price: fd.get("is_flexible_price"),
    is_addon: fd.get("is_addon"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error) };
  const { id, ...row } = parsed.data;

  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("services").update(row).eq("id", id)
    : await supabase.from("services").insert(row);
  if (isUniqueViolation(error)) return { fieldErrors: { name: "Nama sudah dipakai di kategori ini." } };
  if (error?.code === "23503") return { fieldErrors: { category_id: "Kategori tidak ditemukan." } };
  if (error) return { message: "Gagal menyimpan layanan." };

  revalidatePath(PATH);
  revalidatePath("/pengaturan/kategori-layanan");
  return { ok: true, message: id ? "Layanan diperbarui." : "Layanan ditambahkan." };
}

export async function toggleService(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const id = fields.uuid().safeParse(fd.get("id"));
  const active = fields.bool().safeParse(fd.get("active"));
  if (!id.success || !active.success) return { message: "Data tidak valid." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("services").update({ is_active: active.data }).eq("id", id.data).select("id");
  if (error || !data?.length) return { message: "Gagal mengubah status layanan." };
  revalidatePath(PATH);
  return { ok: true, message: active.data ? "Layanan diaktifkan." : "Layanan dinonaktifkan." };
}

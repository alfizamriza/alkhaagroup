"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, isUniqueViolation, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

// facilities has no is_active column: rename or delete (delete cascades to room_facilities).
const PATH = "/pengaturan/fasilitas";
const schema = z.object({ id: fields.uuid().optional(), name: fields.name("Nama fasilitas", 50) });

export async function saveFacility(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const parsed = schema.safeParse({ id: fd.get("id") || undefined, name: fd.get("name") });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error) };
  const { id, name } = parsed.data;

  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("facilities").update({ name }).eq("id", id)
    : await supabase.from("facilities").insert({ name });
  if (isUniqueViolation(error)) return { fieldErrors: { name: "Nama sudah dipakai." } };
  if (error) return { message: "Gagal menyimpan fasilitas." };

  revalidatePath(PATH);
  revalidatePath("/pengaturan/kamar");
  return { ok: true, message: id ? "Fasilitas diperbarui." : "Fasilitas ditambahkan." };
}

export async function deleteFacility(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const id = fields.uuid().safeParse(fd.get("id"));
  if (!id.success) return { message: "Data tidak valid." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("facilities").delete().eq("id", id.data).select("id");
  if (error || !data?.length) return { message: "Gagal menghapus fasilitas." };

  revalidatePath(PATH);
  revalidatePath("/pengaturan/kamar");
  return { ok: true, message: "Fasilitas dihapus." };
}

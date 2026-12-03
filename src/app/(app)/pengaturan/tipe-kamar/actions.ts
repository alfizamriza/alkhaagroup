"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, isUniqueViolation, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { setActiveRow } from "@/lib/master-actions";
import { createClient } from "@/lib/supabase/server";

const PATH = "/pengaturan/tipe-kamar";
const schema = z.object({
  id: fields.uuid().optional(),
  name: fields.name("Nama tipe", 50),
  base_price: fields.rupiah("Harga dasar"),
  base_period: z.enum(["bulanan", "tahunan"], { error: "Pilih periode." }),
  description: fields.optionalText(300),
});

export async function saveRoomType(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const parsed = schema.safeParse({
    id: fd.get("id") || undefined,
    name: fd.get("name"),
    base_price: fd.get("base_price"),
    base_period: fd.get("base_period"),
    description: fd.get("description") ?? "",
  });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error) };
  const { id, ...row } = parsed.data;

  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("room_types").update(row).eq("id", id)
    : await supabase.from("room_types").insert(row);
  if (isUniqueViolation(error)) return { fieldErrors: { name: "Nama sudah dipakai." } };
  if (error) return { message: "Gagal menyimpan tipe kamar." };

  revalidatePath(PATH);
  revalidatePath("/pengaturan/kamar");
  return { ok: true, message: id ? "Tipe kamar diperbarui." : "Tipe kamar ditambahkan." };
}

export async function toggleRoomType(_p: ActionState, fd: FormData) {
  return setActiveRow("room_types", fd, PATH, "tipe kamar");
}

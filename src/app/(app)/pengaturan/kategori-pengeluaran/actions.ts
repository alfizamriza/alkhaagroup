"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, isUniqueViolation, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { setActiveRow } from "@/lib/master-actions";
import { createClient } from "@/lib/supabase/server";

const PATH = "/pengaturan/kategori-pengeluaran";
const schema = z.object({
  id: fields.uuid().optional(),
  business: z.enum(["kost", "barber"], { error: "Pilih usaha." }),
  name: fields.name("Nama kategori", 60),
});

export async function saveExpenseCategory(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const parsed = schema.safeParse({
    id: fd.get("id") || undefined,
    business: fd.get("business"),
    name: fd.get("name"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error) };
  const { id, business, name } = parsed.data;

  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("expense_categories").update({ business, name }).eq("id", id)
    : await supabase.from("expense_categories").insert({ business, name });
  if (isUniqueViolation(error)) return { fieldErrors: { name: "Nama sudah dipakai untuk usaha ini." } };
  if (error) return { message: "Gagal menyimpan kategori." };

  revalidatePath(PATH);
  return { ok: true, message: id ? "Kategori diperbarui." : "Kategori ditambahkan." };
}

export async function toggleExpenseCategory(_p: ActionState, fd: FormData) {
  return setActiveRow("expense_categories", fd, PATH, "kategori");
}

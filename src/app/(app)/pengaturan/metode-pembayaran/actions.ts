"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, isUniqueViolation, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { setActiveRow } from "@/lib/master-actions";
import { createClient } from "@/lib/supabase/server";

const PATH = "/pengaturan/metode-pembayaran";
const schema = z.object({
  id: fields.uuid().optional(),
  name: fields.name("Nama metode", 50),
  requires_proof: fields.checkbox(),
});

export async function savePaymentMethod(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const parsed = schema.safeParse({
    id: fd.get("id") || undefined,
    name: fd.get("name"),
    requires_proof: fd.get("requires_proof"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error) };
  const { id, ...row } = parsed.data;

  const supabase = await createClient();
  // The Midtrans method never asks for a proof photo (the payment is confirmed by Midtrans).
  if (id) {
    const { data: current } = await supabase.from("payment_methods").select("gateway").eq("id", id).maybeSingle();
    if (current?.gateway) row.requires_proof = false;
  }
  const { error } = id
    ? await supabase.from("payment_methods").update(row).eq("id", id)
    : await supabase.from("payment_methods").insert(row);
  if (isUniqueViolation(error)) return { fieldErrors: { name: "Nama sudah dipakai." } };
  if (error) return { message: "Gagal menyimpan metode pembayaran." };

  revalidatePath(PATH);
  return { ok: true, message: id ? "Metode pembayaran diperbarui." : "Metode pembayaran ditambahkan." };
}

export async function togglePaymentMethod(_p: ActionState, fd: FormData) {
  return setActiveRow("payment_methods", fd, PATH, "metode pembayaran");
}

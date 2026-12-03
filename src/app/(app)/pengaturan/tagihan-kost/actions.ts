"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

// Stored as a JSON string ("5") because generate_rent_invoices() reads it with `value #>> '{}'`.
// Only affects invoices created after the change.
const schema = z.object({ rent_due_days: fields.int("Jatuh tempo", 0, 28) });

export async function saveRentSettings(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const parsed = schema.safeParse({ rent_due_days: fd.get("rent_due_days") });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error) };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_settings")
    .upsert({ key: "rent_due_days", value: String(parsed.data.rent_due_days) }, { onConflict: "key" })
    .select("key");
  if (error || data?.length !== 1) return { message: "Gagal menyimpan pengaturan tagihan." };
  revalidatePath("/pengaturan/tagihan-kost");
  return { ok: true, message: "Pengaturan tagihan disimpan. Berlaku untuk tagihan yang dibuat setelah ini." };
}

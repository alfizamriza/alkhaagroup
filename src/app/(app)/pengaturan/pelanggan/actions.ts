"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

// Segment thresholds read by crm_setting() in customer_list() / customer_segment_counts().
const schema = z
  .object({
    crm_winback_days: fields.int("Ambang belum balik", 7, 365),
    crm_card_min_days: fields.int("Ambang kartu 3 minggu", 7, 364),
    crm_loyal_visits: fields.int("Kunjungan pelanggan setia", 2, 100),
  })
  .refine((v) => v.crm_card_min_days < v.crm_winback_days, {
    path: ["crm_card_min_days"],
    error: "Harus lebih kecil dari ambang belum balik.",
  });

export async function saveCrmSettings(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const parsed = schema.safeParse({
    crm_winback_days: fd.get("crm_winback_days"),
    crm_card_min_days: fd.get("crm_card_min_days"),
    crm_loyal_visits: fd.get("crm_loyal_visits"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error) };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_settings")
    .upsert(
      [
        { key: "crm_winback_days", value: parsed.data.crm_winback_days },
        { key: "crm_card_min_days", value: parsed.data.crm_card_min_days },
        { key: "crm_loyal_visits", value: parsed.data.crm_loyal_visits },
      ],
      { onConflict: "key" },
    )
    .select("key");
  if (error || data?.length !== 3) return { message: "Gagal menyimpan pengaturan pelanggan." };
  revalidatePath("/pengaturan/pelanggan");
  revalidatePath("/barber/pelanggan");
  revalidatePath("/dashboard");
  return { ok: true, message: "Pengaturan pelanggan disimpan." };
}

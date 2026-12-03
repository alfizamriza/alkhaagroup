"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

// Values are stored as JSON strings ("10:00", "30") because booking_config(), booked_slots()
// and create_booking() read them with `value #>> '{}'`.

const SLOT_OPTIONS = [15, 20, 30, 45, 60] as const;
const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

const schema = z
  .object({
    open_time: fields.time("Jam buka"),
    close_time: fields.time("Jam tutup"),
    slot_minutes: z.enum(SLOT_OPTIONS.map(String) as [string, ...string[]], { error: "Pilih durasi slot." }),
    booking_max_days_ahead: fields.int("Batas hari ke depan", 1, 90),
  })
  .superRefine((v, ctx) => {
    const open = toMinutes(v.open_time);
    const close = toMinutes(v.close_time);
    if (close <= open) {
      ctx.addIssue({ code: "custom", path: ["close_time"], message: "Jam tutup harus setelah jam buka." });
    } else if (close - open < Number(v.slot_minutes)) {
      ctx.addIssue({ code: "custom", path: ["close_time"], message: "Rentang jam buka lebih pendek dari satu slot." });
    }
  });

export async function saveBookingSettings(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const parsed = schema.safeParse({
    open_time: fd.get("open_time"),
    close_time: fd.get("close_time"),
    slot_minutes: fd.get("slot_minutes"),
    booking_max_days_ahead: fd.get("booking_max_days_ahead"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error) };

  const v = parsed.data;
  const rows = [
    { key: "open_time", value: v.open_time },
    { key: "close_time", value: v.close_time },
    { key: "slot_minutes", value: v.slot_minutes },
    { key: "booking_max_days_ahead", value: String(v.booking_max_days_ahead) },
  ];
  const supabase = await createClient();
  const { data, error } = await supabase.from("app_settings").upsert(rows, { onConflict: "key" }).select("key");
  if (error || data?.length !== rows.length) return { message: "Gagal menyimpan pengaturan booking." };

  revalidatePath("/pengaturan/booking");
  return { ok: true, message: "Pengaturan booking disimpan." };
}

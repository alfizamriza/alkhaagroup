"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

// Status changes go through RPC set_booking_status (status only, allowed transitions enforced in the DB).
const schema = z.object({
  id: z.uuid({ error: "Booking tidak valid." }),
  status: z.enum(["dikonfirmasi", "ditolak", "selesai", "batal"], { error: "Status tidak valid." }),
});

export async function changeBookingStatus(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin", "kasir_barber");
  const parsed = schema.safeParse({ id: fd.get("id"), status: fd.get("status") });
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Data tidak valid." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_booking_status", { p_booking_id: parsed.data.id, p_status: parsed.data.status });
  if (error) {
    if (error.code === "P0001") return { message: `${error.message}.` };
    return { message: "Gagal mengubah status booking." };
  }
  revalidatePath("/barber/booking");
  const label = { dikonfirmasi: "dikonfirmasi", ditolak: "ditolak", selesai: "ditandai selesai", batal: "dibatalkan" }[parsed.data.status];
  return { ok: true, message: `Booking ${label}.` };
}

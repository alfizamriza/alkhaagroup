import "server-only";
import { revalidatePath } from "next/cache";
import { fields, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

type ActiveTable = "payment_methods" | "expense_categories" | "room_types" | "rooms" | "message_templates";

/** Shared activate/deactivate for tables with is_active. Super Admin only; RLS enforces it too. */
export async function setActiveRow(
  table: ActiveTable,
  formData: FormData,
  path: string,
  label: string,
): Promise<ActionState> {
  await requireRole("super_admin");
  const id = fields.uuid().safeParse(formData.get("id"));
  const active = fields.bool().safeParse(formData.get("active"));
  if (!id.success || !active.success) return { message: "Data tidak valid." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from(table)
    .update({ is_active: active.data })
    .eq("id", id.data)
    .select("id");
  if (error || !data?.length) return { message: `Gagal mengubah status ${label}.` };

  revalidatePath(path);
  return { ok: true, message: `${label[0].toUpperCase()}${label.slice(1)} ${active.data ? "diaktifkan" : "dinonaktifkan"}.` };
}

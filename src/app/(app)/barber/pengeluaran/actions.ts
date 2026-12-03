"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { isIsoDate } from "@/lib/barber-day";
import { todayJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

// Barber expenses: insert only (no edit/delete in the app). RLS also enforces, for the kasir:
// barber category, own receipt folder, and a date between today and 7 days back.
const KASIR_DAYS_BACK = 7;

function shift(date: string, days: number) {
  const d = new Date(`${date}T12:00:00+07:00`);
  d.setUTCDate(d.getUTCDate() + days);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
}

const schema = z.object({
  category_id: z.uuid({ error: "Pilih kategori." }),
  amount: fields.rupiah("Jumlah"),
  expense_date: z.string().refine(isIsoDate, { error: "Tanggal tidak valid." }),
  description: fields.optionalText(300),
  receipt_path: z.string().trim().optional(),
});

export async function saveExpense(_p: ActionState, fd: FormData): Promise<ActionState> {
  const profile = await requireRole("super_admin", "kasir_barber");
  const parsed = schema.safeParse({
    category_id: fd.get("category_id") ?? "",
    amount: fd.get("amount") ?? "",
    expense_date: fd.get("expense_date") ?? "",
    description: fd.get("description") ?? "",
    receipt_path: fd.get("receipt_path") ?? "",
  });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error) };
  const { category_id, amount, expense_date, description } = parsed.data;
  const receipt = parsed.data.receipt_path || null;

  const today = todayJakarta();
  if (expense_date > today) return { fieldErrors: { expense_date: "Tanggal tidak boleh di masa depan." } };
  if (profile.role === "kasir_barber" && expense_date < shift(today, -KASIR_DAYS_BACK)) {
    return { fieldErrors: { expense_date: `Kasir hanya bisa mencatat sampai ${KASIR_DAYS_BACK} hari ke belakang.` } };
  }
  if (receipt && !new RegExp(`^barber/receipts/${profile.id}/[0-9a-f-]{36}\\.webp$`).test(receipt)) {
    return { message: "Lokasi foto nota tidak valid. Ambil ulang fotonya." };
  }

  const supabase = await createClient();
  const { data: cat } = await supabase
    .from("expense_categories")
    .select("id")
    .eq("id", category_id)
    .eq("business", "barber")
    .eq("is_active", true)
    .maybeSingle();
  if (!cat) return { fieldErrors: { category_id: "Kategori tidak tersedia untuk barber." } };

  const { error } = await supabase.from("expenses").insert({
    business: "barber",
    category_id,
    amount,
    expense_date,
    description: description ?? null,
    receipt_path: receipt,
  });
  if (error) {
    if (error.code === "42501") return { message: "Pengeluaran ditolak sistem. Periksa kategori, tanggal, dan foto nota." };
    return { message: "Gagal menyimpan pengeluaran." };
  }
  revalidatePath("/barber/pengeluaran");
  return { ok: true, message: "Pengeluaran dicatat." };
}

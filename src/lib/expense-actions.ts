"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, type ActionState } from "@/lib/action-state";
import type { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/session";
import { isIsoDate } from "@/lib/barber-day";
import { todayJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

// Expenses: insert only (no edit/delete in the app). RLS also enforces, for kasir and admin kost:
// own business and an active category of it, own receipt folder, and a date between today and 7 days back.
const DAYS_BACK = 7;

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

const LABEL = { barber: "barber", kost: "kost" } as const;

async function saveFor(business: "barber" | "kost", staffRole: Role, fd: FormData): Promise<ActionState> {
  const profile = await requireRole("super_admin", staffRole);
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
  if (profile.role !== "super_admin" && expense_date < shift(today, -DAYS_BACK)) {
    return { fieldErrors: { expense_date: `Hanya bisa mencatat sampai ${DAYS_BACK} hari ke belakang.` } };
  }
  if (receipt && !new RegExp(`^${business}/receipts/${profile.id}/[0-9a-f-]{36}\\.webp$`).test(receipt)) {
    return { message: "Lokasi foto nota tidak valid. Ambil ulang fotonya." };
  }

  const supabase = await createClient();
  const { data: cat } = await supabase
    .from("expense_categories")
    .select("id")
    .eq("id", category_id)
    .eq("business", business)
    .eq("is_active", true)
    .maybeSingle();
  if (!cat) return { fieldErrors: { category_id: `Kategori tidak tersedia untuk ${LABEL[business]}.` } };

  const { error } = await supabase.from("expenses").insert({
    business,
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
  revalidatePath(`/${business}/pengeluaran`);
  return { ok: true, message: "Pengeluaran dicatat." };
}

export async function saveBarberExpense(_p: ActionState, fd: FormData): Promise<ActionState> {
  return saveFor("barber", "kasir_barber", fd);
}

export async function saveKostExpense(_p: ActionState, fd: FormData): Promise<ActionState> {
  return saveFor("kost", "admin_kost", fd);
}

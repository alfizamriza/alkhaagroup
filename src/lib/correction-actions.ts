"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { isIsoDate } from "@/lib/barber-day";
import { REASON_MAX, REASON_MIN } from "@/lib/correction";
import { createClient } from "@/lib/supabase/server";

// Super Admin corrections. Every change goes through a correct_* function in the database, which
// checks the role again (42501), requires the reason, records before/after in `corrections`, and is
// the only way past guard_correction. Migration 20261210.

const reason = z
  .string({ error: "Alasan wajib diisi." })
  .trim()
  .min(REASON_MIN, { error: `Alasan minimal ${REASON_MIN} karakter.` })
  .max(REASON_MAX, { error: `Alasan maksimal ${REASON_MAX} karakter.` });
const id = z.uuid({ error: "Data tidak valid." });

type RpcError = { code?: string; message: string } | null;

function failed(error: RpcError): ActionState | null {
  if (!error) return null;
  if (error.code === "42501") return { message: "Hanya Super Admin yang bisa melakukan koreksi." };
  // Messages raised by the correct_* functions are already in Indonesian.
  if (error.code === "22023" || error.code === "P0002" || error.code === "P0001") return { message: error.message };
  return { message: "Koreksi gagal disimpan. Coba lagi." };
}

function refreshBarber() {
  revalidatePath("/barber", "layout");
  revalidatePath("/dashboard");
  revalidatePath("/laporan");
}
function refreshKost() {
  revalidatePath("/kost", "layout");
  revalidatePath("/dashboard");
  revalidatePath("/laporan");
}

// ---------- barber transactions ----------
export async function deleteTransaction(input: { id: string; reason: string }): Promise<ActionState> {
  await requireRole("super_admin");
  const p = z.object({ id, reason }).safeParse(input);
  if (!p.success) return { fieldErrors: fieldErrorsOf(p.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("correct_delete_transaction", { p_id: p.data.id, p_reason: p.data.reason });
  const f = failed(error);
  if (f) return f;
  refreshBarber();
  return { ok: true, message: "Transaksi dihapus. Koreksi tercatat." };
}

export async function updateTransactionItem(input: { itemId: string; qty: string; price?: string; reason: string }): Promise<ActionState> {
  await requireRole("super_admin");
  const p = z
    .object({
      itemId: id,
      qty: fields.int("Jumlah", 1, 99),
      price: z.string().optional(),
      reason,
    })
    .safeParse(input);
  if (!p.success) return { fieldErrors: fieldErrorsOf(p.error) };
  let price: number | null = null;
  if (p.data.price !== undefined) {
    const digits = p.data.price.replace(/[.\s]/g, "");
    if (!/^\d+$/.test(digits)) return { fieldErrors: { price: "Harga harus berupa angka." } };
    price = Number(digits);
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("correct_update_transaction_item", {
    p_item_id: p.data.itemId,
    p_qty: p.data.qty,
    // Ignored by the database unless the service is flexible-price (the trigger forces the catalog price).
    p_price: price as number,
    p_reason: p.data.reason,
  });
  const f = failed(error);
  if (f) return f;
  refreshBarber();
  return { ok: true, message: "Item transaksi diubah. Total dan komisi dihitung ulang." };
}

// ---------- kost invoices and payments ----------
export async function deleteRentPayment(input: { id: string; reason: string }): Promise<ActionState> {
  await requireRole("super_admin");
  const p = z.object({ id, reason }).safeParse(input);
  if (!p.success) return { fieldErrors: fieldErrorsOf(p.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("correct_delete_rent_payment", { p_id: p.data.id, p_reason: p.data.reason });
  const f = failed(error);
  if (f) return f;
  refreshKost();
  return { ok: true, message: "Pembayaran dihapus. Status tagihan dihitung ulang." };
}

export async function cancelRentInvoice(input: { id: string; reason: string }): Promise<ActionState> {
  await requireRole("super_admin");
  const p = z.object({ id, reason }).safeParse(input);
  if (!p.success) return { fieldErrors: fieldErrorsOf(p.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("correct_cancel_rent_invoice", { p_id: p.data.id, p_reason: p.data.reason });
  const f = failed(error);
  if (f) return f;
  refreshKost();
  return { ok: true, message: "Tagihan dibatalkan." };
}

export async function deleteRentInvoice(input: { id: string; reason: string }): Promise<ActionState> {
  await requireRole("super_admin");
  const p = z.object({ id, reason }).safeParse(input);
  if (!p.success) return { fieldErrors: fieldErrorsOf(p.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("correct_delete_rent_invoice", { p_id: p.data.id, p_reason: p.data.reason });
  const f = failed(error);
  if (f) return f;
  refreshKost();
  return { ok: true, message: "Tagihan dihapus." };
}

// ---------- expenses ----------
const expenseSchema = z.object({
  id,
  category_id: z.uuid({ error: "Pilih kategori." }),
  amount: fields.rupiah("Jumlah"),
  expense_date: z.string().refine(isIsoDate, { error: "Tanggal tidak valid." }),
  description: fields.optionalText(300),
  reason,
});

export async function updateExpense(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const p = expenseSchema.safeParse({
    id: fd.get("id") ?? "",
    category_id: fd.get("category_id") ?? "",
    amount: fd.get("amount") ?? "",
    expense_date: fd.get("expense_date") ?? "",
    description: fd.get("description") ?? "",
    reason: fd.get("reason") ?? "",
  });
  if (!p.success) return { fieldErrors: fieldErrorsOf(p.error) };
  const supabase = await createClient();
  const { data: row } = await supabase.from("expenses").select("business").eq("id", p.data.id).maybeSingle();
  if (!row) return { message: "Pengeluaran tidak ditemukan." };
  const { error } = await supabase.rpc("correct_update_expense", {
    p_id: p.data.id,
    p_category_id: p.data.category_id,
    p_amount: p.data.amount,
    p_expense_date: p.data.expense_date,
    p_description: p.data.description ?? "",
    p_reason: p.data.reason,
  });
  const f = failed(error);
  if (f) return f;
  revalidatePath(`/${row.business}/pengeluaran`);
  revalidatePath("/dashboard");
  revalidatePath("/laporan");
  return { ok: true, message: "Pengeluaran diubah. Koreksi tercatat." };
}

export async function deleteExpense(input: { id: string; reason: string }): Promise<ActionState> {
  await requireRole("super_admin");
  const p = z.object({ id, reason }).safeParse(input);
  if (!p.success) return { fieldErrors: fieldErrorsOf(p.error) };
  const supabase = await createClient();
  const { data: row } = await supabase.from("expenses").select("business").eq("id", p.data.id).maybeSingle();
  if (!row) return { message: "Pengeluaran tidak ditemukan." };
  const { error } = await supabase.rpc("correct_delete_expense", { p_id: p.data.id, p_reason: p.data.reason });
  const f = failed(error);
  if (f) return f;
  revalidatePath(`/${row.business}/pengeluaran`);
  revalidatePath("/dashboard");
  revalidatePath("/laporan");
  return { ok: true, message: "Pengeluaran dihapus. Koreksi tercatat." };
}

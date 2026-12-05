"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { isIsoDate } from "@/lib/barber-day";
import { todayJakarta } from "@/lib/format";
import { PAYMENT_DAYS_BACK } from "@/lib/kost";
import { kostProofFolder } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";

// Invoice status is derived by the database (derive_invoice_status / refresh_invoice_status), never set here.
// Invoices are created only by the generate_rent_invoices() RPC (amount = room price).

function revalidateInvoices(roomId?: string, tenantId?: string) {
  revalidatePath("/kost");
  revalidatePath("/kost/tagihan");
  if (roomId) revalidatePath(`/kost/kamar/${roomId}`);
  if (tenantId) revalidatePath(`/kost/penghuni/${tenantId}`);
}

export async function generateInvoices(): Promise<ActionState> {
  await requireRole("super_admin", "admin_kost");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("generate_rent_invoices");
  if (error) return { message: error.code === "42501" ? "Anda tidak punya akses untuk membuat tagihan." : "Gagal membuat tagihan." };
  revalidatePath("/kost", "layout");
  const n = Number(data ?? 0);
  return { ok: true, message: n > 0 ? `${n} tagihan baru dibuat.` : "Tidak ada tagihan baru. Semua tagihan jatuh tempo sudah dibuat." };
}

function shift(date: string, days: number) {
  const d = new Date(`${date}T12:00:00+07:00`);
  d.setUTCDate(d.getUTCDate() + days);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
}

const paySchema = z.object({
  invoice_id: z.uuid({ error: "Tagihan tidak valid." }),
  amount: fields.rupiah("Jumlah"),
  paid_at: z.string().refine(isIsoDate, { error: "Tanggal tidak valid." }),
  payment_method_id: z.uuid({ error: "Pilih metode pembayaran." }),
  proof_path: z.string().trim().optional(),
  notes: fields.optionalText(300),
});

export async function savePayment(_p: ActionState, fd: FormData): Promise<ActionState> {
  const profile = await requireRole("super_admin", "admin_kost");
  const parsed = paySchema.safeParse({
    invoice_id: fd.get("invoice_id") ?? "",
    amount: fd.get("amount") ?? "",
    paid_at: fd.get("paid_at") ?? "",
    payment_method_id: fd.get("payment_method_id") ?? "",
    proof_path: fd.get("proof_path") ?? "",
    notes: fd.get("notes") ?? "",
  });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error) };
  const { invoice_id, amount, paid_at, payment_method_id, notes } = parsed.data;
  const proof = parsed.data.proof_path || null;

  const today = todayJakarta();
  if (paid_at > today) return { fieldErrors: { paid_at: "Tanggal tidak boleh di masa depan." } };
  if (profile.role !== "super_admin" && paid_at < shift(today, -PAYMENT_DAYS_BACK)) {
    return { fieldErrors: { paid_at: `Hanya bisa mencatat sampai ${PAYMENT_DAYS_BACK} hari ke belakang.` } };
  }
  if (proof && !new RegExp(`^${kostProofFolder(profile.id)}/[0-9a-f-]{36}\\.webp$`).test(proof)) {
    return { message: "Lokasi foto bukti tidak valid. Ambil ulang fotonya." };
  }

  const supabase = await createClient();
  const [inv, method] = await Promise.all([
    supabase.from("v_rent_invoices").select("id, room_id, tenant_id, remaining_amount").eq("id", invoice_id).maybeSingle(),
    // Gateway methods (QRIS Midtrans) cannot record rent payments.
    supabase.from("payment_methods").select("id, requires_proof").eq("id", payment_method_id).eq("is_active", true).is("gateway", null).maybeSingle(),
  ]);
  if (!inv.data) return { message: "Tagihan tidak ditemukan." };
  if (!method.data) return { fieldErrors: { payment_method_id: "Metode pembayaran tidak tersedia." } };
  if (method.data.requires_proof && !proof) return { message: "Bukti pembayaran wajib untuk metode ini." };
  const remaining = Number(inv.data.remaining_amount);
  if (remaining <= 0) return { message: "Tagihan ini sudah lunas." };
  if (amount > remaining) return { fieldErrors: { amount: "Jumlah melebihi sisa tagihan." } };

  const { error } = await supabase.from("rent_payments").insert({
    invoice_id,
    amount,
    paid_at,
    payment_method_id,
    proof_path: proof,
    notes: notes ?? null,
  });
  if (error) {
    if (error.code === "P0001") return { message: `${error.message}.` };
    if (error.code === "42501") return { message: "Pembayaran ditolak sistem. Periksa tanggal, metode, dan foto bukti." };
    return { message: "Gagal menyimpan pembayaran." };
  }
  revalidateInvoices(inv.data.room_id ?? undefined, inv.data.tenant_id ?? undefined);
  return { ok: true, message: amount === remaining ? "Pembayaran dicatat. Tagihan lunas." : "Pembayaran sebagian dicatat." };
}

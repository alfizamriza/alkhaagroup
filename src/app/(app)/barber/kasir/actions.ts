"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

// Saving goes through RPC create_barber_transaction (header first, then items, in one DB transaction).
// The app never computes commission or total, and never decides the price of a non-flexible service:
// trigger prepare_transaction_item() forces the catalog price, refresh_transaction_total() sets the total.

const itemSchema = z.object({
  serviceId: z.uuid({ error: "Layanan tidak valid." }),
  qty: z.number().int().min(1, { error: "Jumlah minimal 1." }).max(99, { error: "Jumlah maksimal 99." }),
  // Only sent for flexible-price services; ignored by the database for the others.
  price: z.number().int().positive({ error: "Harga harus lebih dari 0." }).max(9_999_999_999).optional(),
});

const schema = z.object({
  barberId: z.uuid({ error: "Pilih tukang cukur." }),
  paymentMethodId: z.uuid({ error: "Pilih metode bayar." }),
  customerName: z.string().trim().max(80, { error: "Nama pelanggan maksimal 80 karakter." }).optional(),
  proofPath: z.string().optional(),
  bookingId: z.uuid({ error: "Booking tidak valid." }).optional(),
  // CRM customer (migration 20261214). The RPC checks it exists; an empty name takes the customer's name.
  customerId: z.uuid({ error: "Pelanggan tidak valid." }).optional(),
  items: z
    .array(itemSchema)
    .min(1, { error: "Keranjang masih kosong." })
    .max(30, { error: "Maksimal 30 item per transaksi." }),
});

export type SaveTransactionInput = z.input<typeof schema>;
export type SaveTransactionResult = { ok: true; id: string; total: number } | { ok: false; message: string };

export async function saveTransaction(input: SaveTransactionInput): Promise<SaveTransactionResult> {
  const profile = await requireRole("super_admin", "kasir_barber");
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  const { barberId, paymentMethodId, customerName, proofPath, bookingId, customerId, items } = parsed.data;

  // The proof must be the caller's own upload: barber/proofs/<own user id>/<uuid>.webp
  if (proofPath && !new RegExp(`^barber/proofs/${profile.id}/[0-9a-f-]{36}\.webp$`).test(proofPath)) {
    return { ok: false, message: "Path bukti pembayaran tidak valid." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_barber_transaction", {
    p_barber_id: barberId,
    p_payment_method_id: paymentMethodId,
    p_customer_name: customerName ?? "",
    p_items: items.map((i) => ({ service_id: i.serviceId, qty: i.qty, price: i.price ?? null })),
    p_proof_path: proofPath ?? "",
    // Linked inside the same database transaction (status -> selesai, transaction_id filled).
    p_booking_id: bookingId,
    p_customer_id: customerId,
  });
  if (error) {
    // P0001 = "raise exception" in the RPC/triggers: messages are written in Indonesian.
    if (error.code === "P0001") return { ok: false, message: `${error.message}.` };
    if (error.code === "42501") return { ok: false, message: "Anda tidak punya akses untuk menyimpan transaksi." };
    return { ok: false, message: "Gagal menyimpan transaksi. Coba lagi." };
  }

  const result = data as { id: string; total: number | string };
  revalidatePath("/barber/kasir");
  revalidatePath("/barber/transaksi");
  if (bookingId) revalidatePath("/barber/booking");
  if (customerId) revalidatePath(`/barber/pelanggan/${customerId}`);
  return { ok: true, id: result.id, total: Number(result.total) };
}

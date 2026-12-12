"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/session";
import {
  applyStatus,
  cancelQris,
  chargeQris,
  getQrisStatus as fetchMidtransStatus,
  isMidtransConfigured,
  MidtransUnavailableError,
  newOrderId,
} from "@/lib/midtrans";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// QRIS through Midtrans Core API. The total is computed here from the catalog in the database,
// never taken from the client. midtrans_payments is written only with the secret key (no client
// write policy); reads go through the caller's session so RLS applies (kasir: own rows only).

const MAX_PENDING = 3;
const FALLBACK_EXPIRY_MS = 15 * 60_000;
const UNAVAILABLE = "Midtrans sedang tidak bisa dihubungi. Pakai metode QRIS biasa dengan foto bukti.";

const cartSchema = z.object({
  barberId: z.uuid({ error: "Pilih tukang cukur." }),
  customerName: z.string().trim().max(80, { error: "Nama pelanggan maksimal 80 karakter." }).optional(),
  bookingId: z.uuid({ error: "Booking tidak valid." }).optional(),
  customerId: z.uuid({ error: "Pelanggan tidak valid." }).optional(),
  items: z
    .array(
      z.object({
        serviceId: z.uuid({ error: "Layanan tidak valid." }),
        qty: z.number().int().min(1, { error: "Jumlah minimal 1." }).max(99, { error: "Jumlah maksimal 99." }),
        price: z.number().int().positive({ error: "Harga harus lebih dari 0." }).max(9_999_999_999).optional(),
      }),
    )
    .min(1, { error: "Keranjang masih kosong." })
    .max(30, { error: "Maksimal 30 item per transaksi." }),
});
const orderIdSchema = z.string().regex(/^TRJ-[0-9]{14}-[A-Z0-9]{6}$/);

export type QrisCartInput = z.input<typeof cartSchema>;
export type QrisStatus = "pending" | "settlement" | "expire" | "cancel" | "deny" | "failure";
export type QrisChargeResult =
  | { ok: true; orderId: string; qrUrl: string; amount: number; expiry: string | null }
  | { ok: false; message: string };
export type QrisStatusResult =
  | { ok: true; orderId: string; status: QrisStatus; amount: number; expiry: string | null; finalized: boolean; transactionId: string | null }
  | { ok: false; message: string };

/** Creates the midtrans_payments row and the QRIS charge. */
export async function createQrisCharge(input: QrisCartInput): Promise<QrisChargeResult> {
  const profile = await requireRole("super_admin", "kasir_barber");
  if (!isMidtransConfigured()) return { ok: false, message: "QRIS Midtrans belum diatur. Pakai metode QRIS biasa dengan foto bukti." };
  const parsed = cartSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  const { barberId, customerName, bookingId, customerId, items } = parsed.data;

  // Reads with the caller's session (RLS): active barber, the Midtrans method, catalog prices.
  const supabase = await createClient();
  const ids = [...new Set(items.map((i) => i.serviceId))];
  const [barberRes, methodRes, serviceRes] = await Promise.all([
    supabase.from("barbers_pick").select("id").eq("id", barberId).eq("is_active", true).maybeSingle(),
    supabase.from("payment_methods").select("id").eq("gateway", "midtrans").eq("is_active", true).maybeSingle(),
    supabase.from("services").select("id, name, price, is_flexible_price").in("id", ids).eq("is_active", true),
  ]);
  if (barberRes.error || methodRes.error || serviceRes.error) return { ok: false, message: "Gagal membaca data kasir. Coba lagi." };
  if (!barberRes.data) return { ok: false, message: "Tukang cukur tidak ditemukan atau nonaktif." };
  if (!methodRes.data) return { ok: false, message: "Metode QRIS (Midtrans) sedang nonaktif." };
  const services = new Map((serviceRes.data ?? []).map((s) => [s.id, s]));

  // The booking is stored on the order now; finalize links it from the row, not from the client.
  if (bookingId) {
    const { data: booking, error } = await supabase
      .from("bookings")
      .select("status, transaction_id")
      .eq("id", bookingId)
      .maybeSingle();
    if (error) return { ok: false, message: "Gagal membaca booking. Coba lagi." };
    if (!booking) return { ok: false, message: "Booking tidak ditemukan." };
    if (booking.transaction_id) return { ok: false, message: "Booking sudah dijadikan transaksi." };
    if (booking.status === "ditolak" || booking.status === "batal") {
      return { ok: false, message: "Booking yang ditolak atau dibatalkan tidak bisa dijadikan transaksi." };
    }
  }

  // The customer is checked with the caller's session (RLS) and stored on the order, like the booking:
  // finalize takes it from the row, never from the client.
  if (customerId) {
    const { data: customer, error } = await supabase.from("customers").select("id").eq("id", customerId).maybeSingle();
    if (error) return { ok: false, message: "Gagal membaca pelanggan. Coba lagi." };
    if (!customer) return { ok: false, message: "Pelanggan tidak ditemukan." };
  }

  // Same rules as create_barber_transaction: catalog price unless flexible with a given price.
  let amount = 0;
  const stored: { service_id: string; qty: number; price: number | null }[] = [];
  for (const i of items) {
    const s = services.get(i.serviceId);
    if (!s) return { ok: false, message: "Ada layanan yang sudah tidak tersedia. Muat ulang halaman." };
    const flexiblePrice = s.is_flexible_price && i.price !== undefined ? i.price : null;
    const unit = flexiblePrice ?? Number(s.price);
    amount += unit * i.qty;
    stored.push({ service_id: i.serviceId, qty: i.qty, price: flexiblePrice });
  }
  if (!Number.isInteger(amount) || amount <= 0) return { ok: false, message: "Nominal QRIS harus rupiah bulat lebih dari 0." };

  const admin = createAdminClient();
  const { count, error: countError } = await admin
    .from("midtrans_payments")
    .select("id", { count: "exact", head: true })
    .eq("created_by", profile.id)
    .eq("status", "pending")
    .gt("expiry_time", new Date().toISOString());
  if (countError) return { ok: false, message: "Gagal memeriksa QRIS yang masih berjalan. Coba lagi." };
  if ((count ?? 0) >= MAX_PENDING) {
    return { ok: false, message: `Masih ada ${MAX_PENDING} QRIS yang belum dibayar. Selesaikan atau batalkan dulu.` };
  }

  const orderId = newOrderId();
  const fallbackExpiry = new Date(Date.now() + FALLBACK_EXPIRY_MS).toISOString();
  const name = customerName?.trim() || null;
  const { error: insertError } = await admin.from("midtrans_payments").insert({
    order_id: orderId,
    amount,
    items: stored,
    barber_id: barberId,
    payment_method_id: methodRes.data.id,
    customer_name: name,
    booking_id: bookingId ?? null,
    customer_id: customerId ?? null,
    created_by: profile.id, // auth.uid() is empty for the secret key
    expiry_time: fallbackExpiry, // replaced by the Midtrans expiry when the charge returns one
  });
  if (insertError) return { ok: false, message: "Gagal menyiapkan QRIS. Coba lagi." };

  let charge;
  try {
    charge = await chargeQris(orderId, amount);
  } catch (e) {
    if (e instanceof MidtransUnavailableError) {
      // No QR was shown, so nobody can pay this order: close it (it no longer counts as pending).
      await admin.from("midtrans_payments").update({ status: "failure" }).eq("order_id", orderId).eq("status", "pending");
      return { ok: false, message: UNAVAILABLE };
    }
    throw e;
  }
  if (!charge.ok) {
    await admin.from("midtrans_payments").update({ status: "failure" }).eq("order_id", orderId).eq("status", "pending");
    return { ok: false, message: "Midtrans menolak membuat QRIS. Pakai metode QRIS biasa dengan foto bukti." };
  }
  await admin
    .from("midtrans_payments")
    .update({
      qr_url: charge.qrUrl,
      midtrans_transaction_id: charge.transactionId,
      ...(charge.expiryTime ? { expiry_time: charge.expiryTime } : {}),
    })
    .eq("order_id", orderId);

  // Midtrans does not document expiry_time for QRIS: fall back to the stored 15 minutes.
  return { ok: true, orderId, qrUrl: charge.qrUrl, amount, expiry: charge.expiryTime ?? fallbackExpiry };
}

async function readOwnRow(orderId: string) {
  const supabase = await createClient();
  return supabase
    .from("midtrans_payments")
    .select("order_id, status, amount, expiry_time, finalized_at, transaction_id, created_by, barber_id, payment_method_id, customer_name, items, booking_id, customer_id")
    .eq("order_id", orderId)
    .maybeSingle();
}

/** Status for the kasir panel (polled every 3 s). Asks Midtrans again while still pending. */
export async function getQrisStatus(orderId: string): Promise<QrisStatusResult> {
  await requireRole("super_admin", "kasir_barber");
  if (!orderIdSchema.safeParse(orderId).success) return { ok: false, message: "Order QRIS tidak valid." };

  let { data: row } = await readOwnRow(orderId); // RLS: kasir sees only own rows
  if (!row) return { ok: false, message: "Order QRIS tidak ditemukan." };

  if (row.status === "pending" && isMidtransConfigured()) {
    try {
      const status = await fetchMidtransStatus(orderId);
      const applied = await applyStatus(status);
      if (applied.ok) row = (await readOwnRow(orderId)).data ?? row;
    } catch (e) {
      if (!(e instanceof MidtransUnavailableError)) throw e;
      // Keep the stored status; the webhook may still update it.
    }
  }

  return {
    ok: true,
    orderId: row.order_id,
    status: row.status as QrisStatus,
    amount: Number(row.amount),
    expiry: row.expiry_time,
    finalized: !!row.finalized_at,
    transactionId: row.transaction_id,
  };
}

/** Cancels the caller's own pending QRIS. */
export async function cancelQrisCharge(orderId: string): Promise<QrisStatusResult> {
  const profile = await requireRole("super_admin", "kasir_barber");
  if (!orderIdSchema.safeParse(orderId).success) return { ok: false, message: "Order QRIS tidak valid." };
  const { data: row } = await readOwnRow(orderId);
  if (!row || row.created_by !== profile.id) return { ok: false, message: "Order QRIS tidak ditemukan." };
  if (row.status !== "pending") return getQrisStatus(orderId);

  try {
    await cancelQris(orderId);
    await applyStatus(await fetchMidtransStatus(orderId));
  } catch (e) {
    if (e instanceof MidtransUnavailableError) return { ok: false, message: UNAVAILABLE };
    throw e;
  }
  const after = await getQrisStatus(orderId);
  if (after.ok && after.status === "pending") {
    return { ok: false, message: "QRIS belum bisa dibatalkan. Coba lagi sebentar." };
  }
  return after;
}

export type QrisFinalizeResult = { ok: true; transactionId: string; total: number; already: boolean } | { ok: false; message: string };

/**
 * Turns the caller's own paid QRIS order into a barber transaction. Uses the caller's session (not
 * the secret key), so RLS and every trigger apply. The cart comes from midtrans_payments, not from
 * the client; create_barber_transaction checks it again and links the order in the same database
 * transaction. One order gives at most one transaction (row lock + finalized_at + unique link).
 * The booking also comes from the row (chosen at charge time), so reopening the QR keeps it.
 */
export async function finalizeQrisTransaction(orderId: string): Promise<QrisFinalizeResult> {
  const profile = await requireRole("super_admin", "kasir_barber");
  if (!orderIdSchema.safeParse(orderId).success) return { ok: false, message: "Order QRIS tidak valid." };

  const current = await getQrisStatus(orderId); // refreshes from Midtrans while pending
  if (!current.ok) return current;
  const { data: row } = await readOwnRow(orderId);
  if (!row || row.created_by !== profile.id) return { ok: false, message: "Order QRIS tidak ditemukan." };
  if (row.finalized_at) {
    return row.transaction_id
      ? { ok: true, transactionId: row.transaction_id, total: Number(row.amount), already: true }
      : { ok: false, message: "Pembayaran QRIS ini sudah pernah dijadikan transaksi lalu dihapus lewat koreksi." };
  }
  if (row.status !== "settlement") return { ok: false, message: "Pembayaran QRIS belum lunas." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_barber_transaction", {
    p_barber_id: row.barber_id,
    p_payment_method_id: row.payment_method_id,
    p_customer_name: row.customer_name ?? "",
    p_items: row.items,
    p_proof_path: "",
    p_booking_id: row.booking_id ?? undefined,
    p_midtrans_order_id: orderId,
    p_customer_id: row.customer_id ?? undefined,
  });
  if (error) {
    // A parallel finalize won the row lock: report its transaction instead of an error.
    const again = (await readOwnRow(orderId)).data;
    if (again?.finalized_at && again.transaction_id) {
      return { ok: true, transactionId: again.transaction_id, total: Number(again.amount), already: true };
    }
    if (error.code === "P0001" || error.code === "22023") return { ok: false, message: `${error.message}.` };
    if (error.code === "42501") return { ok: false, message: "Anda tidak punya akses untuk menyimpan transaksi ini." };
    return { ok: false, message: "Gagal menyimpan transaksi. Coba lagi; pembayaran QRIS tetap tercatat." };
  }

  const result = data as { id: string; total: number | string };
  revalidatePath("/barber/kasir");
  revalidatePath("/barber/transaksi");
  if (row.booking_id) revalidatePath("/barber/booking");
  return { ok: true, transactionId: result.id, total: Number(result.total), already: false };
}

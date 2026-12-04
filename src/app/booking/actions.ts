"use server";

import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { z } from "zod";
import { fieldErrorsOf, type ActionState } from "@/lib/action-state";
import { normalizePhone, PHONE_RE } from "@/lib/booking-public";
import { isIsoDate } from "@/lib/barber-day";
import { createAdminClient } from "@/lib/supabase/admin";

// Public booking (no login). The anon role cannot call create_booking (migration 20261211):
// this action checks Cloudflare Turnstile, hashes the client IP, and calls the function with the
// secret key. create_booking still validates everything and enforces capacity and both limits.

export type BookingState = ActionState & {
  /** The chosen slot was taken meanwhile: the page reloads the full slots. */
  slotTaken?: boolean;
};

const schema = z.object({
  service_id: z.uuid({ error: "Pilih layanan." }),
  barber_id: z.union([z.literal(""), z.uuid({ error: "Tukang cukur tidak valid." })]),
  booking_date: z.string().refine(isIsoDate, { error: "Pilih tanggal." }),
  booking_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Pilih jam." }),
  customer_name: z
    .string()
    .trim()
    .min(2, { error: "Nama minimal 2 huruf." })
    .max(80, { error: "Nama maksimal 80 karakter." }),
  customer_phone: z
    .string()
    .transform(normalizePhone)
    .pipe(z.string().regex(PHONE_RE, { error: "Nomor WhatsApp tidak valid. Contoh: 0812 3456 7890." })),
  notes: z.string().trim().max(300, { error: "Catatan maksimal 300 karakter." }),
});

// Messages raised by create_booking -> what the customer sees.
const DB_MESSAGES: { match: string; message: string; slotTaken?: boolean }[] = [
  { match: "sudah dibooking", message: "Jam itu baru saja dibooking orang lain. Silakan pilih jam lain.", slotTaken: true },
  { match: "sudah penuh", message: "Jam itu sudah penuh. Silakan pilih jam lain.", slotTaken: true },
  { match: "sudah lewat", message: "Jam itu sudah lewat. Silakan pilih jam lain.", slotTaken: true },
  { match: "di luar jam buka", message: "Jam itu di luar jam buka barbershop. Silakan pilih jam lain.", slotTaken: true },
  { match: "jadwal slot", message: "Jam itu tidak tersedia. Silakan pilih jam dari daftar.", slotTaken: true },
  { match: "rentang", message: "Tanggal itu belum bisa dibooking. Silakan pilih tanggal dari daftar." },
  {
    match: "Batas booking aktif",
    message: "Nomor ini sudah punya 3 booking yang belum selesai. Tunggu sampai booking sebelumnya selesai atau hubungi barbershop.",
  },
  { match: "Terlalu banyak booking", message: "Terlalu banyak booking dari perangkat ini. Coba lagi sekitar 1 jam lagi." },
  { match: "Layanan tidak tersedia", message: "Layanan itu sudah tidak tersedia. Muat ulang halaman lalu pilih layanan lain." },
  { match: "Tukang cukur tidak tersedia", message: "Tukang cukur itu sedang tidak tersedia. Pilih tukang cukur lain atau “Siapa saja”." },
  { match: "Nomor WhatsApp", message: "Nomor WhatsApp tidak valid. Contoh: 0812 3456 7890." },
  { match: "Nama tidak valid", message: "Nama minimal 2 huruf." },
  { match: "Catatan terlalu panjang", message: "Catatan maksimal 300 karakter." },
];

async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "unknown";
}

async function verifyTurnstile(token: string, ip: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret || !token) return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, ...(ip !== "unknown" ? { remoteip: ip } : {}) }),
      cache: "no-store",
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}

export async function submitBooking(_prev: BookingState, formData: FormData): Promise<BookingState> {
  if (!process.env.TURNSTILE_SECRET_KEY || !process.env.TURNSTILE_SITE_KEY) {
    return { message: "Booking online belum bisa dipakai. Silakan hubungi barbershop." };
  }

  const parsed = schema.safeParse({
    service_id: formData.get("service_id") ?? "",
    barber_id: formData.get("barber_id") ?? "",
    booking_date: formData.get("booking_date") ?? "",
    booking_time: formData.get("booking_time") ?? "",
    customer_name: formData.get("customer_name") ?? "",
    customer_phone: formData.get("customer_phone") ?? "",
    notes: formData.get("notes") ?? "",
  });
  if (!parsed.success) {
    return { message: "Periksa lagi isian yang ditandai.", fieldErrors: fieldErrorsOf(parsed.error) };
  }

  const ip = await clientIp();
  const token = String(formData.get("cf-turnstile-response") ?? "");
  if (!(await verifyTurnstile(token, ip))) {
    return { message: "Verifikasi keamanan gagal atau kedaluwarsa. Centang ulang verifikasi lalu kirim lagi." };
  }

  const secretKey = process.env.SUPABASE_SECRET_KEY ?? "";
  const ipHash = createHmac("sha256", secretKey).update(`booking-ip:${ip}`).digest("hex");

  const v = parsed.data;
  const { error } = await createAdminClient().rpc("create_booking", {
    p_name: v.customer_name,
    p_phone: v.customer_phone,
    p_service: v.service_id,
    // p_barber has no default in SQL: send null for "Siapa saja" (generated type says string).
    p_barber: (v.barber_id || null) as string,
    p_date: v.booking_date,
    p_time: v.booking_time,
    p_notes: v.notes || undefined,
    p_ip_hash: ipHash,
  });
  if (error) {
    const known = DB_MESSAGES.find((m) => error.message.includes(m.match));
    if (known) return { message: known.message, slotTaken: known.slotTaken };
    console.error("create_booking failed", error.code, error.message);
    return { message: "Booking gagal dikirim. Coba lagi sebentar lagi." };
  }
  return { ok: true, message: "Booking terkirim." };
}

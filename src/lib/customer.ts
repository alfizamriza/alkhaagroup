// Customer (CRM) helpers. Client-safe: no server imports.
// The database is the source of truth: normalize_phone() and the reminder rules run there too.
import { z } from "zod";

/** Same rules as public.normalize_phone(): 08xx / +62 8xx / 62 8xx / 8xx -> 628xxxxxxxx, else null. */
export function normalizePhone(raw: string): string | null {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("0")) d = `62${d.slice(1)}`;
  else if (d.startsWith("8")) d = `62${d}`;
  return /^628\d{7,11}$/.test(d) ? d : null;
}

/** 6281234567890 -> "0812-3456-7890" (how people write it locally). */
export function formatPhone(phone: string): string {
  const local = phone.startsWith("62") ? `0${phone.slice(2)}` : phone;
  return local.replace(/^(\d{4})(\d{4})(\d+)$/, "$1-$2-$3");
}

/** 6281234567890 -> "62812*****890". For logs and error reports; never log a full number. */
export function maskPhone(phone: string): string {
  if (phone.length <= 8) return "*".repeat(phone.length);
  return `${phone.slice(0, 5)}${"*".repeat(phone.length - 8)}${phone.slice(-3)}`;
}

export const phoneSchema = z
  .string({ error: "Nomor WhatsApp wajib diisi." })
  .trim()
  .min(1, { error: "Nomor WhatsApp wajib diisi." })
  .transform((v, ctx) => {
    const n = normalizePhone(v);
    if (!n) {
      ctx.addIssue({ code: "custom", message: "Nomor WhatsApp tidak valid. Contoh: 0812-3456-7890." });
      return z.NEVER;
    }
    return n;
  });

export const SEGMENTS = [
  { value: "semua", label: "Semua" },
  { value: "belum_balik", label: "Belum balik" },
  { value: "setia", label: "Setia" },
  { value: "sekali", label: "Sekali datang" },
  { value: "ulang_tahun", label: "Ulang tahun bulan ini" },
] as const;
export type Segment = (typeof SEGMENTS)[number]["value"];
export const WINBACK_DAY_OPTIONS = [30, 45, 60] as const;

export function isSegment(v: unknown): v is Segment {
  return SEGMENTS.some((s) => s.value === v);
}

/** Minimum days between two reminders to the same customer (also enforced by the database). */
export const REMINDER_GAP_DAYS = 14;

export type ContactStatus = { tone: "ok" | "neutral" | "danger"; label: string; canContact: boolean };

export function contactStatus(c: { marketing_consent: boolean; opt_out_at: string | null }): ContactStatus {
  if (c.opt_out_at) return { tone: "danger", label: "Tidak mau dihubungi", canContact: false };
  if (!c.marketing_consent) return { tone: "neutral", label: "Belum setuju dihubungi", canContact: false };
  return { tone: "ok", label: "Bisa dihubungi", canContact: true };
}

/** "hari ini", "kemarin", "12 hari lalu", or "belum pernah". */
export function daysAgoLabel(days: number | null): string {
  if (days === null) return "belum pernah";
  if (days <= 0) return "hari ini";
  if (days === 1) return "kemarin";
  return `${days} hari lalu`;
}

/** Days left before the next reminder is allowed (0 = allowed now). */
export function reminderWaitDays(lastReminderAt: string | null, now = Date.now()): number {
  if (!lastReminderAt) return 0;
  const next = new Date(lastReminderAt).getTime() + REMINDER_GAP_DAYS * 86_400_000;
  return next <= now ? 0 : Math.ceil((next - now) / 86_400_000);
}

export type TemplateVars = { nama: string; hari: string; layanan: string; barber: string };

/** Fills {nama} {hari} {layanan} {barber}. Unknown placeholders stay as written. */
export function renderTemplate(body: string, vars: TemplateVars): string {
  return body.replace(/\{(nama|hari|layanan|barber)\}/g, (_, k: keyof TemplateVars) => vars[k]);
}

/** Click-to-chat link. The text is URL-encoded; nothing is sent until the user presses send in WhatsApp. */
export function waUrl(phone: string, text: string): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export const TEMPLATE_KINDS = [
  { value: "winback", label: "Ajak balik" },
  { value: "loyal", label: "Pelanggan setia" },
  { value: "birthday", label: "Ulang tahun" },
] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number]["value"];

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/session";
import { contactStatus, renderTemplate, waUrl } from "@/lib/customer";
import { createClient } from "@/lib/supabase/server";
import { loadCustomerStats, templateVars } from "./data";

export type ReminderResult = { ok: true; url: string; text: string } | { ok: false; message: string };

/**
 * Builds the message on the server from the template and the customer's stats (never from client text),
 * records it in customer_reminders, and returns the wa.me link. The database refuses the insert when the
 * customer has not agreed, opted out, or was reminded less than 14 days ago (guard_customer_reminder).
 * Nothing is sent automatically: the kasir presses send in WhatsApp.
 */
export async function sendReminder(customerId: string, templateId: string): Promise<ReminderResult> {
  await requireRole("super_admin", "kasir_barber");
  if (!z.uuid().safeParse(customerId).success || !z.uuid().safeParse(templateId).success) {
    return { ok: false, message: "Data pengingat tidak valid." };
  }
  const supabase = await createClient();
  const [customerRes, templateRes] = await Promise.all([
    supabase.from("customers").select("id, name, phone, marketing_consent, opt_out_at").eq("id", customerId).maybeSingle(),
    supabase.from("message_templates").select("id, body").eq("id", templateId).eq("is_active", true).maybeSingle(),
  ]);
  if (customerRes.error || templateRes.error) return { ok: false, message: "Gagal membaca data. Coba lagi." };
  const customer = customerRes.data;
  if (!customer) return { ok: false, message: "Pelanggan tidak ditemukan." };
  if (!templateRes.data) return { ok: false, message: "Template tidak ditemukan atau nonaktif." };
  if (!contactStatus(customer).canContact) return { ok: false, message: "Pelanggan tidak bersedia menerima pesan promosi." };

  const stats = await loadCustomerStats(customer.id, customer.phone);
  const text = renderTemplate(templateRes.data.body, templateVars(customer.name, stats)).slice(0, 1000);

  const { error } = await supabase
    .from("customer_reminders")
    .insert({ customer_id: customer.id, template_id: templateRes.data.id, message_text: text });
  if (error) {
    // Messages from guard_customer_reminder() are written in Indonesian.
    if (error.code === "22023" || error.code === "P0002") return { ok: false, message: `${error.message}.` };
    return { ok: false, message: "Gagal mencatat pengingat. Coba lagi." };
  }
  revalidatePath(`/barber/pelanggan/${customer.id}`);
  revalidatePath("/barber/pelanggan");
  return { ok: true, url: waUrl(customer.phone, text), text };
}

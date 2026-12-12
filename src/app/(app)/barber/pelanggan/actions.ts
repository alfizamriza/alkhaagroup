"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, isUniqueViolation, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { normalizePhone, phoneSchema } from "@/lib/customer";
import { createClient } from "@/lib/supabase/server";

// Customers: kasir and Super Admin (RLS: customers_kasir_* and super_admin_all). The database trigger
// prepare_customer() normalizes the phone and sets consent_at / opt_out_at; delete is Super Admin only.
// Never log phone numbers.

export type CustomerPick = { id: string; name: string; phone: string };
export type CustomerActionState = ActionState & { customer?: CustomerPick };

const todayJkt = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());

const schema = z.object({
  id: z.uuid().optional(),
  name: fields.name("Nama pelanggan"),
  phone: phoneSchema,
  birth_date: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .refine((v) => !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v >= "1900-01-01" && v <= todayJkt()), {
      error: "Tanggal lahir tidak valid.",
    }),
  notes: fields.optionalText(500),
  marketing_consent: fields.checkbox(),
});

function revalidate(id?: string) {
  revalidatePath("/barber/pelanggan");
  if (id) revalidatePath(`/barber/pelanggan/${id}`);
}

/** Add (no id) or edit (id) a customer. Returns the customer so the kasir can select it at once. */
export async function saveCustomer(_prev: CustomerActionState, formData: FormData): Promise<CustomerActionState> {
  await requireRole("super_admin", "kasir_barber");
  const parsed = schema.safeParse({
    id: formData.get("id") || undefined,
    name: formData.get("name") ?? "",
    phone: formData.get("phone") ?? "",
    birth_date: formData.get("birth_date") ?? "",
    notes: formData.get("notes") ?? "",
    marketing_consent: formData.get("marketing_consent"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error) };
  const { id, ...row } = parsed.data;

  const supabase = await createClient();
  const res = id
    ? await supabase
        .from("customers")
        .update({ name: row.name, phone: row.phone, birth_date: row.birth_date ?? null, notes: row.notes ?? null, marketing_consent: row.marketing_consent })
        .eq("id", id)
        .select("id, name, phone")
        .maybeSingle()
    : await supabase
        .from("customers")
        .insert({ name: row.name, phone: row.phone, birth_date: row.birth_date ?? null, notes: row.notes ?? null, marketing_consent: row.marketing_consent })
        .select("id, name, phone")
        .single();
  if (res.error) {
    if (isUniqueViolation(res.error)) return { fieldErrors: { phone: "Nomor ini sudah terdaftar untuk pelanggan lain." } };
    if (res.error.code === "22023") return { fieldErrors: { phone: "Nomor WhatsApp tidak valid. Contoh: 0812-3456-7890." } };
    return { message: "Gagal menyimpan pelanggan. Coba lagi." };
  }
  if (!res.data) return { message: "Pelanggan tidak ditemukan." };
  revalidate(res.data.id);
  return { ok: true, message: id ? "Data pelanggan disimpan." : "Pelanggan ditambahkan.", customer: res.data };
}

/**
 * consent=false: the customer asked not to be contacted (opt-out; the database stamps the time).
 * consent=true: the customer agreed again (clears the opt-out).
 */
export async function setCustomerConsent(id: string, consent: boolean): Promise<ActionState> {
  await requireRole("super_admin", "kasir_barber");
  if (!z.uuid().safeParse(id).success) return { message: "Pelanggan tidak valid." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .update(consent ? { marketing_consent: true, opt_out_at: null } : { opt_out_at: new Date().toISOString() })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error || !data) return { message: "Gagal mengubah persetujuan. Coba lagi." };
  revalidate(id);
  return {
    ok: true,
    message: consent ? "Pelanggan setuju dihubungi lagi." : "Pelanggan tidak akan dihubungi untuk promosi.",
  };
}

/** Super Admin only (RLS too). Transactions keep their customer name; customer_id becomes empty. */
export async function deleteCustomer(id: string): Promise<ActionState> {
  await requireRole("super_admin");
  if (!z.uuid().safeParse(id).success) return { message: "Pelanggan tidak valid." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("customers").delete().eq("id", id).select("id");
  if (error || !data?.length) return { message: "Gagal menghapus pelanggan." };
  revalidate();
  return { ok: true, message: "Pelanggan dihapus." };
}

/** Kasir autocomplete: name contains, or phone contains the typed digits (08xx is matched as 628xx). */
export async function searchCustomers(query: string): Promise<CustomerPick[]> {
  await requireRole("super_admin", "kasir_barber");
  const q = query.trim().slice(0, 40);
  if (q.length < 2) return [];
  const supabase = await createClient();
  let digits = q.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  const name = q.replace(/[\\%_,()]/g, " ").trim();
  const filters = [name ? `name.ilike.%${name}%` : null, digits.length >= 3 ? `phone.like.%${digits}%` : null].filter(Boolean);
  if (!filters.length) return [];
  const { data, error } = await supabase.from("customers").select("id, name, phone").or(filters.join(",")).order("name").limit(8);
  if (error) return [];
  return data ?? [];
}

/** Exact phone lookup (booking -> customer). */
export async function findCustomerByPhone(phone: string): Promise<CustomerPick | null> {
  await requireRole("super_admin", "kasir_barber");
  const n = normalizePhone(phone);
  if (!n) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("customers").select("id, name, phone").eq("phone", n).maybeSingle();
  return data ?? null;
}

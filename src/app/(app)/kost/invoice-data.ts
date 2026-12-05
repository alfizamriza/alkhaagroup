import "server-only";
import { CONTRACT_REMINDER_DAYS, type InvoiceFilter, type InvoiceStatus } from "@/lib/kost";
import { todayJakarta } from "@/lib/format";
import { MEDIA_BUCKET } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";

export type PaymentRow = {
  id: string;
  date: string;
  amount: number;
  method: string;
  hasProof: boolean;
  proofUrl: string | null;
};
export type InvoiceRow = {
  id: string;
  tenantId: string;
  tenantName: string;
  phone: string | null;
  roomId: string;
  roomNumber: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  amount: number;
  paid: number;
  remaining: number;
  status: InvoiceStatus;
  overdue: boolean;
  payments: PaymentRow[];
};
export type PayMethod = { id: string; name: string; requiresProof: boolean };
export type ContractReminder = { tenantId: string; name: string; phone: string | null; roomId: string; roomNumber: string; endDate: string };

const PROOF_URL_SECONDS = 600;
const LIST_LIMIT = 200;

/** Invoices from v_rent_invoices (security invoker: RLS applies), with payments and signed proof URLs. */
export async function loadInvoices({ filter = "semua", tenantId }: { filter?: InvoiceFilter; tenantId?: string }) {
  const supabase = await createClient();
  let q = supabase
    .from("v_rent_invoices")
    .select("id, tenant_id, tenant_name, room_id, room_number, period_start, period_end, amount, due_date, status, paid_amount, remaining_amount, is_overdue");
  if (tenantId) q = q.eq("tenant_id", tenantId);
  if (filter === "belum") q = q.neq("status", "lunas");
  if (filter === "telat") q = q.eq("is_overdue", true);
  if (filter === "lunas") q = q.eq("status", "lunas");
  const ascending = filter === "belum" || filter === "telat";
  const { data, error } = await q.order("due_date", { ascending }).order("room_number").limit(LIST_LIMIT);
  if (error) throw new Error("Gagal memuat tagihan.");
  const rows = (data ?? []).filter((r) => r.id && r.tenant_id);
  if (rows.length === 0) return [] as InvoiceRow[];

  const ids = rows.map((r) => r.id!);
  const tenantIds = [...new Set(rows.map((r) => r.tenant_id!))];
  const [pays, tenants] = await Promise.all([
    supabase
      .from("rent_payments")
      .select("id, invoice_id, paid_at, amount, proof_path, created_at, payment_methods(name)")
      .in("invoice_id", ids)
      .order("paid_at")
      .order("created_at"),
    supabase.from("tenants").select("id, phone").in("id", tenantIds),
  ]);
  if (pays.error || tenants.error) throw new Error("Gagal memuat pembayaran.");

  const paths = (pays.data ?? []).map((p) => p.proof_path).filter((p): p is string => !!p);
  const urls: Record<string, string> = {};
  if (paths.length) {
    const { data: signed } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrls(paths, PROOF_URL_SECONDS);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls[s.path] = s.signedUrl;
  }
  const phone = new Map((tenants.data ?? []).map((t) => [t.id, t.phone]));
  const byInvoice = new Map<string, PaymentRow[]>();
  for (const p of pays.data ?? []) {
    const list = byInvoice.get(p.invoice_id) ?? [];
    list.push({
      id: p.id,
      date: p.paid_at,
      amount: Number(p.amount),
      method: (p.payment_methods as { name: string } | null)?.name ?? "-",
      hasProof: !!p.proof_path,
      proofUrl: p.proof_path ? (urls[p.proof_path] ?? null) : null,
    });
    byInvoice.set(p.invoice_id, list);
  }

  return rows.map((r) => ({
    id: r.id!,
    tenantId: r.tenant_id!,
    tenantName: r.tenant_name ?? "-",
    phone: phone.get(r.tenant_id!) ?? null,
    roomId: r.room_id!,
    roomNumber: r.room_number ?? "-",
    periodStart: r.period_start!,
    periodEnd: r.period_end!,
    dueDate: r.due_date!,
    amount: Number(r.amount),
    paid: Number(r.paid_amount),
    remaining: Number(r.remaining_amount),
    status: r.status!,
    overdue: !!r.is_overdue,
    payments: byInvoice.get(r.id!) ?? [],
  }));
}

export async function loadPayMethods(): Promise<PayMethod[]> {
  const supabase = await createClient();
  // Gateway methods (QRIS Midtrans) are for the barber kasir only.
  const { data, error } = await supabase
    .from("payment_methods")
    .select("id, name, requires_proof")
    .eq("is_active", true)
    .is("gateway", null)
    .order("name");
  if (error) throw new Error("Gagal memuat metode pembayaran.");
  return (data ?? []).map((m) => ({ id: m.id, name: m.name, requiresProof: m.requires_proof }));
}

/** Active tenants whose contract ends within CONTRACT_REMINDER_DAYS days (or already passed). */
export async function loadContractReminders(): Promise<ContractReminder[]> {
  const supabase = await createClient();
  const d = new Date(`${todayJakarta()}T12:00:00+07:00`);
  d.setUTCDate(d.getUTCDate() + CONTRACT_REMINDER_DAYS);
  const limit = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
  const { data, error } = await supabase
    .from("tenants")
    .select("id, full_name, phone, room_id, end_date, rooms(room_number)")
    .eq("status", "aktif")
    .not("end_date", "is", null)
    .lte("end_date", limit)
    .order("end_date");
  if (error) throw new Error("Gagal memuat kontrak yang akan berakhir.");
  return (data ?? []).map((t) => ({
    tenantId: t.id,
    name: t.full_name,
    phone: t.phone,
    roomId: t.room_id,
    roomNumber: (t.rooms as { room_number: string } | null)?.room_number ?? "-",
    endDate: t.end_date!,
  }));
}

import { CreditCard } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/master/back-link";
import { MasterView } from "@/components/master/master-view";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { savePaymentMethod, togglePaymentMethod } from "./actions";

export const metadata: Metadata = { title: "Metode Pembayaran · Alkhaa Group" };

export default async function PaymentMethodsPage() {
  await requireRole("super_admin");
  const supabase = await createClient();
  const { data, error } = await supabase.from("payment_methods").select("id, name, is_active, requires_proof, gateway").order("name");
  if (error) throw new Error("Gagal memuat metode pembayaran.");

  return (
    <MasterView
      back={<BackLink href="/pengaturan" label="Pengaturan" />}
      title="Metode Pembayaran"
      addLabel="Tambah Metode"
      itemLabel="Metode pembayaran"
      emptyIcon={<CreditCard className="size-6" aria-hidden />}
      items={(data ?? []).map((m) => ({
        id: m.id,
        title: m.name,
        tags: m.gateway ? ["Lewat Midtrans, khusus kasir barber"] : m.requires_proof ? ["Wajib bukti foto"] : undefined,
        isActive: m.is_active,
        values: { name: m.name, requires_proof: String(m.requires_proof) },
      }))}
      fields={[
        { name: "name", label: "Nama metode", type: "text", placeholder: "Contoh: QRIS" },
        { name: "requires_proof", label: "Wajib bukti foto", type: "checkbox", hint: "Kasir wajib memotret bukti bayar (mis. QRIS, transfer)." },
      ]}
      saveAction={savePaymentMethod}
      toggleAction={togglePaymentMethod}
    />
  );
}

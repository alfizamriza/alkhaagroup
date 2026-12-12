"use client";

import { BellOff, Pencil, Trash2, UserCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Dialog } from "@/components/ui/dialog";
import { FormMessage } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import { StatusDot } from "@/components/ui/status-dot";
import { contactStatus, formatPhone } from "@/lib/customer";
import { formatDate } from "@/lib/format";
import { deleteCustomer, setCustomerConsent } from "../actions";
import { CustomerForm } from "../customer-form";

type Customer = {
  id: string;
  name: string;
  phone: string;
  birthDate: string | null;
  notes: string | null;
  marketingConsent: boolean;
  optOutAt: string | null;
  consentAt: string | null;
};

type Confirm = "optout" | "consent" | "delete" | null;

export function CustomerActions({
  customer,
  isSuperAdmin,
  favoriteService,
  lastBarber,
}: {
  customer: Customer;
  isSuperAdmin: boolean;
  favoriteService: string | null;
  lastBarber: string | null;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const status = contactStatus({ marketing_consent: customer.marketingConsent, opt_out_at: customer.optOutAt });

  const run = (kind: Exclude<Confirm, null>) =>
    startTransition(async () => {
      const res = kind === "delete" ? await deleteCustomer(customer.id) : await setCustomerConsent(customer.id, kind === "consent");
      setConfirm(null);
      if (!res.ok) return setMessage({ tone: "error", text: res.message ?? "Gagal." });
      if (kind === "delete") return router.replace("/barber/pelanggan");
      setMessage({ tone: "success", text: res.message ?? "Tersimpan." });
      router.refresh();
    });

  const row = "flex flex-col gap-0.5";
  return (
    <section aria-labelledby="data-pelanggan" className="flex flex-col gap-4 rounded-card bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="data-pelanggan" className="text-base font-semibold">
          Data pelanggan
        </h2>
        <PillButton variant="secondary" className="bg-bg" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditing(true)}>
          Ubah
        </PillButton>
      </div>
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        <div className={row}>
          <dt className="text-xs text-muted">Nomor WhatsApp</dt>
          <dd className="font-medium tabular-nums">{formatPhone(customer.phone)}</dd>
        </div>
        <div className={row}>
          <dt className="text-xs text-muted">Tanggal lahir</dt>
          <dd className="font-medium">{customer.birthDate ? formatDate(`${customer.birthDate}T12:00:00+07:00`) : "-"}</dd>
        </div>
        <div className={row}>
          <dt className="text-xs text-muted">Layanan favorit</dt>
          <dd className="font-medium">{favoriteService ?? "-"}</dd>
        </div>
        <div className={row}>
          <dt className="text-xs text-muted">Tukang cukur terakhir</dt>
          <dd className="font-medium">{lastBarber ?? "-"}</dd>
        </div>
        <div className={`${row} sm:col-span-2`}>
          <dt className="text-xs text-muted">Catatan</dt>
          <dd className="whitespace-pre-line font-medium">{customer.notes ?? "-"}</dd>
        </div>
        <div className={`${row} sm:col-span-2`}>
          <dt className="text-xs text-muted">Persetujuan dihubungi</dt>
          <dd className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <StatusDot tone={status.tone} label={status.label} />
            <span className="text-xs text-muted">
              {customer.optOutAt
                ? `sejak ${formatDate(customer.optOutAt)}`
                : customer.marketingConsent && customer.consentAt
                  ? `setuju ${formatDate(customer.consentAt)}`
                  : ""}
            </span>
          </dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-2">
        {status.canContact ? (
          <PillButton variant="secondary" className="bg-bg" icon={<BellOff className="size-4" aria-hidden />} onClick={() => setConfirm("optout")}>
            Tidak mau dihubungi
          </PillButton>
        ) : (
          <PillButton variant="secondary" className="bg-bg" icon={<UserCheck className="size-4" aria-hidden />} onClick={() => setConfirm("consent")}>
            Pelanggan setuju dihubungi
          </PillButton>
        )}
        {isSuperAdmin && (
          <PillButton variant="secondary" className="bg-bg text-danger" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setConfirm("delete")}>
            Hapus pelanggan
          </PillButton>
        )}
      </div>

      <Dialog open={editing} onClose={() => setEditing(false)} title="Ubah data pelanggan">
        <CustomerForm
          customer={{
            id: customer.id,
            name: customer.name,
            phone: customer.phone,
            birthDate: customer.birthDate,
            notes: customer.notes,
            marketingConsent: customer.marketingConsent,
          }}
          onDone={(_, m) => {
            setEditing(false);
            setMessage({ tone: "success", text: m ?? "Tersimpan." });
            router.refresh();
          }}
        />
      </Dialog>

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === "delete" ? "Hapus pelanggan?" : confirm === "optout" ? "Pelanggan tidak mau dihubungi?" : "Pelanggan setuju dihubungi?"}
        description={
          confirm === "delete"
            ? `${customer.name} dan riwayat pengingatnya dihapus. Transaksi lama tetap ada dengan nama pelanggan.`
            : confirm === "optout"
              ? "Pelanggan tidak akan muncul di segmen dan tombol WhatsApp dinonaktifkan."
              : "Pastikan pelanggan sendiri yang meminta. Pengingat WhatsApp bisa dikirim lagi."
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (confirm) run(confirm);
          }}
          className="flex flex-col gap-2"
        >
          <PillButton type="submit" disabled={pending} className="w-full">
            {pending ? "Menyimpan…" : confirm === "delete" ? "Ya, hapus" : "Ya, simpan"}
          </PillButton>
        </form>
      </Dialog>
    </section>
  );
}

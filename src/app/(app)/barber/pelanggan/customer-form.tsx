"use client";

import { useEffect, useRef } from "react";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import { formatPhone } from "@/lib/customer";
import { useFormAction } from "@/lib/use-form-action";
import { saveCustomer, type CustomerPick } from "./actions";

export type CustomerFormValues = {
  id: string;
  name: string;
  phone: string;
  birthDate: string | null;
  notes: string | null;
  marketingConsent: boolean;
};

/**
 * Add or edit a customer. `quick` (kasir): name, number and consent only.
 * `defaults` prefills a new customer (e.g. from a booking).
 */
export function CustomerForm({
  customer,
  quick = false,
  defaults,
  onDone,
}: {
  customer?: CustomerFormValues;
  quick?: boolean;
  defaults?: { name?: string; phone?: string };
  onDone: (c: CustomerPick, message?: string) => void;
}) {
  const [state, onSubmit, pending] = useFormAction(saveCustomer);
  const called = useRef(false);
  useEffect(() => {
    const s = state as typeof state & { customer?: CustomerPick };
    if (s.ok && s.customer && !called.current) {
      called.current = true;
      onDone(s.customer, s.message);
    }
  }, [state, onDone]);
  const err = state.fieldErrors ?? {};
  const p = quick ? "q" : "c";
  const a = (k: string) => (err[k] ? { "aria-invalid": true, "aria-describedby": `${p}-${k}-error` } : {});

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {customer && <input type="hidden" name="id" value={customer.id} />}
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <Field label="Nama pelanggan" htmlFor={`${p}-name`} error={err.name}>
        <Input id={`${p}-name`} name="name" defaultValue={customer?.name ?? defaults?.name ?? ""} maxLength={80} autoComplete="off" autoFocus {...a("name")} />
      </Field>
      <Field label="Nomor WhatsApp" htmlFor={`${p}-phone`} error={err.phone} hint="Contoh: 0812-3456-7890">
        <Input
          id={`${p}-phone`}
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          defaultValue={customer ? formatPhone(customer.phone) : (defaults?.phone ?? "")}
          {...a("phone")}
        />
      </Field>
      {!quick && (
        <>
          <Field label="Tanggal lahir (opsional)" htmlFor={`${p}-birth_date`} error={err.birth_date} hint="Untuk ucapan ulang tahun.">
            <Input id={`${p}-birth_date`} name="birth_date" type="date" defaultValue={customer?.birthDate ?? ""} {...a("birth_date")} />
          </Field>
          <Field label="Catatan (opsional)" htmlFor={`${p}-notes`} error={err.notes} hint="Misalnya model rambut favorit. Jangan tulis data sensitif.">
            <textarea
              id={`${p}-notes`}
              name="notes"
              rows={2}
              maxLength={500}
              defaultValue={customer?.notes ?? ""}
              className="w-full rounded-input bg-bg px-4 py-3 text-sm outline-none focus:bg-surface focus:ring-2 focus:ring-ink"
            />
          </Field>
        </>
      )}
      <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-input bg-bg px-4 py-3 text-sm">
        <input
          type="checkbox"
          name="marketing_consent"
          defaultChecked={customer?.marketingConsent ?? false}
          className="mt-0.5 size-5 shrink-0 accent-[var(--ink)]"
        />
        <span>
          <span className="block font-medium">Pelanggan setuju dihubungi lewat WhatsApp</span>
          <span className="text-xs text-muted">Untuk pengingat dan promo. Tanyakan dulu ke pelanggan; bisa dibatalkan kapan saja.</span>
        </span>
      </label>
      <PillButton type="submit" disabled={pending} className="mt-1 w-full">
        {pending ? "Menyimpan…" : customer ? "Simpan perubahan" : "Tambah pelanggan"}
      </PillButton>
    </form>
  );
}

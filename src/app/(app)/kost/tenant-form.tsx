"use client";

import { useEffect, useRef } from "react";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import { RupiahInput } from "@/components/ui/rupiah-input";
import { useFormAction } from "@/lib/use-form-action";
import { saveTenant } from "./actions";
import type { TenantRow } from "./data";

/** Add a tenant to an empty room (roomId) or edit an active tenant (tenant). */
export function TenantForm({
  roomId,
  tenant,
  today,
  onDone,
}: {
  roomId?: string;
  tenant?: TenantRow;
  today: string;
  onDone: (m?: string) => void;
}) {
  const [state, onSubmit, pending] = useFormAction(saveTenant);
  const called = useRef(false);
  useEffect(() => {
    if (state.ok && !called.current) {
      called.current = true;
      onDone(state.message);
    }
  }, [state, onDone]);
  const err = state.fieldErrors ?? {};
  const a = (k: string) => (err[k] ? { "aria-invalid": true, "aria-describedby": `t-${k}-error` } : {});

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {tenant ? <input type="hidden" name="id" value={tenant.id} /> : <input type="hidden" name="room_id" value={roomId} />}
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <Field label="Nama penghuni" htmlFor="t-full_name" error={err.full_name}>
        <Input id="t-full_name" name="full_name" defaultValue={tenant?.fullName} autoFocus autoComplete="off" {...a("full_name")} />
      </Field>
      <Field label="Nomor WhatsApp (opsional)" htmlFor="t-phone" error={err.phone}>
        <Input id="t-phone" name="phone" type="tel" inputMode="tel" defaultValue={tenant?.phone ?? ""} {...a("phone")} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tanggal mulai" htmlFor="t-start_date" error={err.start_date}>
          <Input id="t-start_date" name="start_date" type="date" defaultValue={tenant?.startDate ?? today} {...a("start_date")} />
        </Field>
        <Field label="Rencana selesai (opsional)" htmlFor="t-end_date" error={err.end_date} hint="Akhir kontrak">
          <Input id="t-end_date" name="end_date" type="date" defaultValue={tenant?.endDate ?? ""} {...a("end_date")} />
        </Field>
      </div>
      <Field label="Deposit" htmlFor="t-deposit" error={err.deposit} hint="Kosongkan jika tanpa deposit.">
        <RupiahInput id="t-deposit" name="deposit" defaultValue={tenant && tenant.deposit > 0 ? tenant.deposit : ""} {...a("deposit")} />
      </Field>
      <Field label="Catatan (opsional)" htmlFor="t-notes" error={err.notes}>
        <textarea
          id="t-notes"
          name="notes"
          rows={2}
          maxLength={500}
          defaultValue={tenant?.notes ?? ""}
          className="w-full rounded-input bg-bg px-4 py-3 text-sm outline-none focus:bg-surface focus:ring-2 focus:ring-ink"
        />
      </Field>
      <PillButton type="submit" disabled={pending} className="mt-2 w-full">
        {pending ? "Menyimpan…" : tenant ? "Simpan perubahan" : "Tambah penghuni"}
      </PillButton>
    </form>
  );
}

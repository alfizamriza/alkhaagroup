"use client";

import { useEffect, useRef } from "react";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import { useFormAction } from "@/lib/use-form-action";
import { saveBarber } from "./actions";
import { CommissionFields } from "./commission-fields";
import type { BarberRow } from "./data";

export function BarberForm({ barber, onDone }: { barber?: BarberRow; onDone: (m?: string) => void }) {
  const [state, onSubmit, pending] = useFormAction(saveBarber);
  const called = useRef(false);
  useEffect(() => {
    if (state.ok && !called.current) {
      called.current = true;
      onDone(state.message);
    }
  }, [state, onDone]);
  const err = state.fieldErrors ?? {};

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {barber && <input type="hidden" name="id" value={barber.id} />}
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <Field label="Nama" htmlFor="b-name" error={err.name}>
        <Input id="b-name" name="name" defaultValue={barber?.name} autoFocus aria-invalid={err.name ? true : undefined} />
      </Field>
      <Field label="Nomor kontak (opsional)" htmlFor="b-phone" error={err.phone}>
        <Input id="b-phone" name="phone" type="tel" inputMode="tel" defaultValue={barber?.phone ?? ""} aria-invalid={err.phone ? true : undefined} />
      </Field>
      <CommissionFields
        idPrefix="b"
        defaultType={barber?.commissionType}
        defaultValue={barber?.commissionValue}
        errors={err}
      />
      <p className="text-xs text-muted">Perubahan bagi hasil hanya berlaku untuk transaksi baru.</p>
      <PillButton type="submit" disabled={pending} className="mt-2 w-full">
        {pending ? "Menyimpan…" : "Simpan"}
      </PillButton>
    </form>
  );
}

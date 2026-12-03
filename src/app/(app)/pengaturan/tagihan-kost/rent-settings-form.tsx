"use client";

import { Card, SectionTitle } from "@/components/ui/card";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import { useFormAction } from "@/lib/use-form-action";
import { saveRentSettings } from "./actions";

export function RentSettingsForm({ dueDays }: { dueDays: string }) {
  const [state, onSubmit, pending] = useFormAction(saveRentSettings);
  const err = state.fieldErrors ?? {};
  return (
    <Card className="max-w-xl">
      <SectionTitle subtitle="Dipakai saat tombol Buat tagihan jatuh tempo ditekan">Jatuh tempo tagihan</SectionTitle>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {state.message && <FormMessage tone={state.ok ? "success" : "error"}>{state.message}</FormMessage>}
        <Field
          label="Jatuh tempo (hari setelah awal periode)"
          htmlFor="r-due"
          error={err.rent_due_days}
          hint="0 berarti jatuh tempo di hari pertama periode. Maksimal 28."
        >
          <Input
            id="r-due"
            name="rent_due_days"
            inputMode="numeric"
            defaultValue={dueDays}
            aria-invalid={err.rent_due_days ? true : undefined}
            aria-describedby={err.rent_due_days ? "r-due-error" : undefined}
          />
        </Field>
        <PillButton type="submit" disabled={pending} className="mt-2 w-full sm:w-auto sm:self-start">
          {pending ? "Menyimpan…" : "Simpan pengaturan"}
        </PillButton>
      </form>
    </Card>
  );
}

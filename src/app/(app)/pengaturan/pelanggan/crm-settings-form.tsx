"use client";

import { Card, SectionTitle } from "@/components/ui/card";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import { useFormAction } from "@/lib/use-form-action";
import { saveCrmSettings } from "./actions";

export function CrmSettingsForm({ winbackDays, cardMinDays, loyalVisits }: { winbackDays: string; cardMinDays: string; loyalVisits: string }) {
  const [state, onSubmit, pending] = useFormAction(saveCrmSettings);
  const err = state.fieldErrors ?? {};
  const a = (k: string) => (err[k] ? { "aria-invalid": true, "aria-describedby": `crm-${k}-error` } : {});
  return (
    <Card className="max-w-xl">
      <SectionTitle subtitle="Dipakai di halaman Pelanggan dan kartu dashboard">Segmen pelanggan</SectionTitle>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {state.message && <FormMessage tone={state.ok ? "success" : "error"}>{state.message}</FormMessage>}
        <Field label="Belum balik setelah (hari)" htmlFor="crm-crm_winback_days" error={err.crm_winback_days} hint="Ambang bawaan segmen Belum balik dan Sekali datang. Kasir tetap bisa memilih 30, 45, atau 60 hari.">
          <Input id="crm-crm_winback_days" name="crm_winback_days" inputMode="numeric" defaultValue={winbackDays} {...a("crm_winback_days")} />
        </Field>
        <Field
          label="Kartu dashboard: tab 3 minggu mulai (hari)"
          htmlFor="crm-crm_card_min_days"
          error={err.crm_card_min_days}
          hint="Tab 3 minggu berisi pelanggan yang tidak datang dari angka ini sampai sehari sebelum ambang belum balik; tab 1 bulan+ mulai dari ambang belum balik."
        >
          <Input id="crm-crm_card_min_days" name="crm_card_min_days" inputMode="numeric" defaultValue={cardMinDays} {...a("crm_card_min_days")} />
        </Field>
        <Field label="Pelanggan setia: minimal kunjungan" htmlFor="crm-crm_loyal_visits" error={err.crm_loyal_visits}>
          <Input id="crm-crm_loyal_visits" name="crm_loyal_visits" inputMode="numeric" defaultValue={loyalVisits} {...a("crm_loyal_visits")} />
        </Field>
        <PillButton type="submit" disabled={pending} className="mt-2 w-full sm:w-auto sm:self-start">
          {pending ? "Menyimpan…" : "Simpan pengaturan"}
        </PillButton>
      </form>
    </Card>
  );
}

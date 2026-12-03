"use client";

import { useState } from "react";
import { Card, SectionTitle } from "@/components/ui/card";
import { Field, FormMessage, Input, Select } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import { useFormAction } from "@/lib/use-form-action";
import { saveBookingSettings } from "./actions";

export type BookingSettings = { openTime: string; closeTime: string; slotMinutes: string; maxDaysAhead: string };

const SLOTS = ["15", "20", "30", "45", "60"];

function slotCount(open: string, close: string, slot: string) {
  const m = (t: string) => (/^\d{2}:\d{2}$/.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : NaN);
  const n = Math.floor((m(close) - m(open)) / Number(slot));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function BookingSettingsForm({ settings }: { settings: BookingSettings }) {
  const [state, onSubmit, pending] = useFormAction(saveBookingSettings);
  const [open, setOpen] = useState(settings.openTime);
  const [close, setClose] = useState(settings.closeTime);
  const [slot, setSlot] = useState(SLOTS.includes(settings.slotMinutes) ? settings.slotMinutes : "30");
  const err = state.fieldErrors ?? {};
  const a = (k: string) => (err[k] ? { "aria-invalid": true, "aria-describedby": `b-${k}-error` } : {});
  const count = slotCount(open, close, slot);

  return (
    <Card className="max-w-xl">
      <SectionTitle subtitle="Dipakai halaman booking publik untuk menampilkan jam yang tersedia">Jam dan slot</SectionTitle>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {state.message && <FormMessage tone={state.ok ? "success" : "error"}>{state.message}</FormMessage>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Jam buka" htmlFor="b-open_time" error={err.open_time}>
            <Input id="b-open_time" name="open_time" type="time" value={open} onChange={(e) => setOpen(e.target.value)} {...a("open_time")} />
          </Field>
          <Field label="Jam tutup" htmlFor="b-close_time" error={err.close_time}>
            <Input id="b-close_time" name="close_time" type="time" value={close} onChange={(e) => setClose(e.target.value)} {...a("close_time")} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Durasi slot" htmlFor="b-slot_minutes" error={err.slot_minutes}>
            <Select id="b-slot_minutes" name="slot_minutes" value={slot} onChange={(e) => setSlot(e.target.value)}>
              {SLOTS.map((s) => (
                <option key={s} value={s}>
                  {s} menit
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Batas hari ke depan" htmlFor="b-max" error={err.booking_max_days_ahead} hint="1 sampai 90 hari">
            <Input id="b-max" name="booking_max_days_ahead" inputMode="numeric" defaultValue={settings.maxDaysAhead} {...a("booking_max_days_ahead")} />
          </Field>
        </div>
        <p className="rounded-input bg-bg px-4 py-3 text-sm text-muted" aria-live="polite">
          {count > 0 ? `${count} slot per hari per tukang cukur.` : "Jam tutup harus setelah jam buka."}
        </p>
        <PillButton type="submit" disabled={pending} className="mt-2 w-full sm:w-auto sm:self-start">
          {pending ? "Menyimpan…" : "Simpan pengaturan"}
        </PillButton>
      </form>
    </Card>
  );
}

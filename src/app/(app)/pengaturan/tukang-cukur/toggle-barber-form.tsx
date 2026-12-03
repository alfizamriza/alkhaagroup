"use client";

import { useActionState, useEffect, useRef } from "react";
import { FormMessage } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import type { ActionState } from "@/lib/action-state";
import { toggleBarber } from "./actions";
import type { BarberRow } from "./data";

export function ToggleBarberForm({
  barber,
  onDone,
  onCancel,
}: {
  barber: BarberRow;
  onDone: (m?: string) => void;
  onCancel: () => void;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(toggleBarber, {});
  const called = useRef(false);
  useEffect(() => {
    if (state.ok && !called.current) {
      called.current = true;
      onDone(state.message);
    }
  }, [state, onDone]);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={barber.id} />
      <input type="hidden" name="active" value={barber.isActive ? "false" : "true"} />
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <p className="text-sm text-muted">
        {barber.isActive
          ? "Tidak muncul di kasir dan booking. Riwayat transaksi tetap tersimpan."
          : "Muncul lagi di kasir dan booking."}
      </p>
      <div className="flex gap-2">
        <PillButton variant="secondary" className="flex-1 bg-bg" onClick={onCancel}>
          Batal
        </PillButton>
        <PillButton type="submit" disabled={pending} className="flex-1">
          {pending ? "Memproses…" : barber.isActive ? "Nonaktifkan" : "Aktifkan"}
        </PillButton>
      </div>
    </form>
  );
}

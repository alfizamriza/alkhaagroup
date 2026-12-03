"use client";

import { useEffect, useRef } from "react";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import { useFormAction } from "@/lib/use-form-action";
import { recordStockMovement } from "./actions";
import type { StockItemRow } from "./stock-view";

export type MovementType = "masuk" | "keluar" | "koreksi";

export const MOVEMENT_TITLE: Record<MovementType, string> = {
  masuk: "Stok masuk",
  keluar: "Stok keluar",
  koreksi: "Koreksi stok",
};

export function StockMovementForm({
  item,
  movement,
  onDone,
}: {
  item: StockItemRow;
  movement: MovementType;
  onDone: (m?: string) => void;
}) {
  const [state, onSubmit, pending] = useFormAction(recordStockMovement);
  const called = useRef(false);
  useEffect(() => {
    if (state.ok && !called.current) {
      called.current = true;
      onDone(state.message);
    }
  }, [state, onDone]);
  const err = state.fieldErrors ?? {};
  const isFix = movement === "koreksi";

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="item_id" value={item.id} />
      <input type="hidden" name="movement_type" value={movement} />
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <Field
        label={isFix ? `Jumlah hasil hitung (${item.unit})` : `Jumlah (${item.unit})`}
        htmlFor="m-qty"
        error={err.qty}
        hint={isFix ? "Isi jumlah fisik yang ada sekarang. Selisihnya dihitung otomatis saat disimpan." : undefined}
      >
        <Input
          id="m-qty"
          name="qty"
          inputMode="decimal"
          autoFocus
          aria-invalid={err.qty ? true : undefined}
          aria-describedby={err.qty ? "m-qty-error" : undefined}
        />
      </Field>
      <Field label={isFix ? "Alasan koreksi" : "Catatan (opsional)"} htmlFor="m-notes" error={err.notes}>
        <Input
          id="m-notes"
          name="notes"
          maxLength={200}
          placeholder={isFix ? "Contoh: hitung ulang akhir bulan" : undefined}
          aria-invalid={err.notes ? true : undefined}
          aria-describedby={err.notes ? "m-notes-error" : undefined}
        />
      </Field>
      <PillButton type="submit" disabled={pending} className="mt-2 w-full">
        {pending ? "Menyimpan…" : "Simpan"}
      </PillButton>
    </form>
  );
}

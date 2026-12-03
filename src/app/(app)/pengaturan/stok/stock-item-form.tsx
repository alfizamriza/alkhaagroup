"use client";

import { useEffect, useRef } from "react";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import { formatQty } from "@/lib/format";
import { useFormAction } from "@/lib/use-form-action";
import { saveStockItem } from "./actions";
import type { StockItemRow } from "./stock-view";

export function StockItemForm({ item, onDone }: { item?: StockItemRow; onDone: (m?: string) => void }) {
  const [state, onSubmit, pending] = useFormAction(saveStockItem);
  const called = useRef(false);
  useEffect(() => {
    if (state.ok && !called.current) {
      called.current = true;
      onDone(state.message);
    }
  }, [state, onDone]);
  const err = state.fieldErrors ?? {};
  const a = (k: string) => (err[k] ? { "aria-invalid": true, "aria-describedby": `s-${k}-error` } : {});

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {item && <input type="hidden" name="id" value={item.id} />}
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <Field label="Nama item" htmlFor="s-name" error={err.name}>
        <Input id="s-name" name="name" defaultValue={item?.name} autoFocus {...a("name")} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Satuan" htmlFor="s-unit" error={err.unit} hint="Contoh: pcs, botol, ml">
          <Input id="s-unit" name="unit" defaultValue={item?.unit ?? "pcs"} {...a("unit")} />
        </Field>
        <Field label="Stok minimum" htmlFor="s-min_quantity" error={err.min_quantity}>
          <Input
            id="s-min_quantity"
            name="min_quantity"
            inputMode="decimal"
            defaultValue={item ? formatQty(item.minQuantity).replace(/\./g, "") : "0"}
            {...a("min_quantity")}
          />
        </Field>
      </div>
      {item ? (
        <p className="rounded-input bg-bg px-4 py-3 text-sm text-muted">
          Stok sekarang {formatQty(item.quantity)} {item.unit}. Jumlah stok diubah lewat Masuk, Keluar, atau Koreksi.
        </p>
      ) : (
        <Field label="Stok awal (opsional)" htmlFor="s-initial_qty" error={err.initial_qty} hint="Dicatat sebagai stok masuk.">
          <Input id="s-initial_qty" name="initial_qty" inputMode="decimal" {...a("initial_qty")} />
        </Field>
      )}
      <PillButton type="submit" disabled={pending} className="mt-2 w-full">
        {pending ? "Menyimpan…" : "Simpan item"}
      </PillButton>
    </form>
  );
}

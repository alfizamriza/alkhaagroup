"use client";

import { useActionState, useEffect, useRef } from "react";
import { FormMessage } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import type { ActionState } from "@/lib/action-state";
import { toggleStockItem } from "./actions";
import type { StockItemRow } from "./stock-view";

export function ToggleStockForm({
  item,
  onDone,
  onCancel,
}: {
  item: StockItemRow;
  onDone: (m?: string) => void;
  onCancel: () => void;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(toggleStockItem, {});
  const called = useRef(false);
  useEffect(() => {
    if (state.ok && !called.current) {
      called.current = true;
      onDone(state.message);
    }
  }, [state, onDone]);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="active" value={item.isActive ? "false" : "true"} />
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <p className="text-sm text-muted">
        {item.isActive
          ? "Item disembunyikan dari pencatatan stok. Riwayat pergerakan tetap tersimpan."
          : "Item bisa dicatat lagi pergerakannya."}
      </p>
      <div className="flex gap-2">
        <PillButton variant="secondary" className="flex-1 bg-bg" onClick={onCancel}>
          Batal
        </PillButton>
        <PillButton type="submit" disabled={pending} className="flex-1">
          {pending ? "Memproses…" : item.isActive ? "Nonaktifkan" : "Aktifkan"}
        </PillButton>
      </div>
    </form>
  );
}

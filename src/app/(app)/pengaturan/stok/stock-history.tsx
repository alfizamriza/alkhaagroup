"use client";

import { useEffect, useState } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { FormMessage } from "@/components/ui/field";
import { cx } from "@/lib/cx";
import { formatDateTime, formatQty } from "@/lib/format";
import { getStockHistory, type StockMovementRow } from "./actions";
import type { StockItemRow } from "./stock-view";

const LABEL = { masuk: "Masuk", keluar: "Keluar", koreksi: "Koreksi" } as const;

export function StockHistory({ item }: { item: StockItemRow }) {
  const [state, setState] = useState<{ rows?: StockMovementRow[]; error?: string } | null>(null);
  useEffect(() => {
    let alive = true;
    getStockHistory(item.id).then(
      (r) => alive && setState(r),
      () => alive && setState({ error: "Gagal memuat riwayat." }),
    );
    return () => {
      alive = false;
    };
  }, [item.id]);

  if (!state) return <p className="py-6 text-center text-sm text-muted" role="status">Memuat riwayat…</p>;
  if (state.error) return <FormMessage tone="error">{state.error}</FormMessage>;
  if (!state.rows?.length) return <EmptyState title="Belum ada pergerakan" />;
  return (
    <ul className="flex flex-col gap-2">
      {state.rows.map((m) => {
        const signed = m.type === "keluar" ? -m.qty : m.qty;
        return (
          <li key={m.id} className="flex items-start gap-3 rounded-[18px] bg-bg p-3 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{LABEL[m.type]}</p>
              <p className="text-xs text-muted">
                {formatDateTime(m.createdAt)}
                {m.by ? ` · ${m.by}` : ""}
              </p>
              {m.notes && <p className="mt-1 text-xs">{m.notes}</p>}
            </div>
            <span className={cx("shrink-0 font-semibold tabular-nums", signed < 0 ? "text-danger" : "text-ok")}>
              {signed > 0 ? "+" : ""}
              {formatQty(signed)} {item.unit}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

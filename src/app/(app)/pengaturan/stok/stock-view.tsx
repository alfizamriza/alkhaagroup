"use client";

import { ArrowDownToLine, ArrowUpFromLine, History, Package, Pencil, Plus, Power, Scale } from "lucide-react";
import { useState } from "react";
import { BackLink } from "@/components/master/back-link";
import { Card, SectionTitle } from "@/components/ui/card";
import { DataCard } from "@/components/ui/data-card";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { FormMessage } from "@/components/ui/field";
import { FilterBar } from "@/components/ui/filter-bar";
import { PageHeader } from "@/components/ui/page-header";
import { PillButton } from "@/components/ui/pill-button";
import { StatNumber } from "@/components/ui/stat-number";
import { formatQty } from "@/lib/format";
import { StockHistory } from "./stock-history";
import { StockItemForm } from "./stock-item-form";
import { MOVEMENT_TITLE, StockMovementForm, type MovementType } from "./stock-movement-form";
import { ToggleStockForm } from "./toggle-stock-form";

export type StockItemRow = {
  id: string;
  name: string;
  unit: string;
  quantity: number;
  minQuantity: number;
  isActive: boolean;
  /** From view v_low_stock. */
  isLow: boolean;
};

type Mode =
  | { type: "form"; item?: StockItemRow }
  | { type: "move"; item: StockItemRow; movement: MovementType }
  | { type: "history"; item: StockItemRow }
  | { type: "toggle"; item: StockItemRow }
  | null;

const smallBtn = "inline-flex min-h-11 items-center gap-1.5 rounded-chip bg-bg px-3 text-xs font-semibold hover:bg-line";

export function StockView({ items }: { items: StockItemRow[] }) {
  const [mode, setMode] = useState<Mode>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState("semua");
  const done = (m?: string) => {
    setMode(null);
    if (m) setNotice(m);
  };
  const open = (m: Mode) => {
    setNotice(null);
    setMode(m);
  };
  const low = items.filter((i) => i.isLow);
  const active = items.filter((i) => i.isActive).length;
  const visible = items.filter((i) =>
    filter === "menipis" ? i.isLow : filter === "aktif" ? i.isActive : filter === "nonaktif" ? !i.isActive : true,
  );

  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/pengaturan" label="Pengaturan" />
      <PageHeader
        title="Stok Bahan"
        action={
          <PillButton icon={<Plus className="size-4" aria-hidden />} onClick={() => open({ type: "form" })}>
            Tambah Item
          </PillButton>
        }
        stats={
          <>
            <StatNumber value={String(active)} label="Item aktif" tone="ok" />
            <StatNumber value={String(low.length)} label="Stok menipis" tone="warn" />
          </>
        }
      />
      {notice && <FormMessage tone="success">{notice}</FormMessage>}

      {low.length > 0 && (
        <Card tone="accent">
          <SectionTitle subtitle="Stok sama dengan atau di bawah minimum">Stok menipis</SectionTitle>
          <ul className="flex flex-col gap-2">
            {low.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 rounded-[18px] bg-white/60 p-3">
                <Package className="size-4" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{i.name}</span>
                <span className="text-sm tabular-nums">
                  {formatQty(i.quantity)} / min {formatQty(i.minQuantity)} {i.unit}
                </span>
                <PillButton onClick={() => open({ type: "move", item: i, movement: "masuk" })}>Stok Masuk</PillButton>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <FilterBar
        label="Filter stok"
        onChange={setFilter}
        options={[
          { value: "semua", label: "Semua" },
          { value: "menipis", label: "Menipis", tone: "warn" },
          { value: "aktif", label: "Aktif", tone: "ok" },
          { value: "nonaktif", label: "Nonaktif", tone: "neutral" },
        ]}
      />

      {visible.length === 0 ? (
        <div className="rounded-card bg-surface p-5">
          <EmptyState
            icon={<Package className="size-6" aria-hidden />}
            title={items.length === 0 ? "Belum ada item stok" : "Tidak ada item pada filter ini"}
            description={items.length === 0 ? 'Klik "Tambah Item" untuk menambah bahan.' : undefined}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((i) => (
            <DataCard
              key={i.id}
              title={i.name}
              subtitle={`Minimum ${formatQty(i.minQuantity)} ${i.unit}`}
              tags={[i.unit]}
              meta={`${formatQty(i.quantity)} ${i.unit}`}
              status={
                !i.isActive
                  ? { tone: "neutral", label: "Nonaktif" }
                  : i.isLow
                    ? { tone: "warn", label: "Menipis" }
                    : { tone: "ok", label: "Aman" }
              }
              menu={null}
              footer={
                <>
                  {i.isActive && (
                    <>
                      <button type="button" className={smallBtn} onClick={() => open({ type: "move", item: i, movement: "masuk" })}>
                        <ArrowDownToLine className="size-4" aria-hidden /> Masuk
                      </button>
                      <button type="button" className={smallBtn} onClick={() => open({ type: "move", item: i, movement: "keluar" })}>
                        <ArrowUpFromLine className="size-4" aria-hidden /> Keluar
                      </button>
                      <button type="button" className={smallBtn} onClick={() => open({ type: "move", item: i, movement: "koreksi" })}>
                        <Scale className="size-4" aria-hidden /> Koreksi
                      </button>
                    </>
                  )}
                  <button type="button" className={smallBtn} onClick={() => open({ type: "history", item: i })}>
                    <History className="size-4" aria-hidden /> Riwayat
                  </button>
                  <button type="button" className={smallBtn} onClick={() => open({ type: "form", item: i })}>
                    <Pencil className="size-4" aria-hidden /> Ubah
                  </button>
                  <button type="button" className={smallBtn} onClick={() => open({ type: "toggle", item: i })}>
                    <Power className="size-4" aria-hidden /> {i.isActive ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                </>
              }
            />
          ))}
        </div>
      )}

      <Dialog
        open={mode?.type === "form"}
        onClose={() => setMode(null)}
        title={mode?.type === "form" && mode.item ? `Ubah ${mode.item.name}` : "Tambah item stok"}
      >
        {mode?.type === "form" && <StockItemForm item={mode.item} onDone={done} />}
      </Dialog>
      <Dialog
        open={mode?.type === "move"}
        onClose={() => setMode(null)}
        title={mode?.type === "move" ? MOVEMENT_TITLE[mode.movement] : ""}
        description={mode?.type === "move" ? `${mode.item.name} · stok sekarang ${formatQty(mode.item.quantity)} ${mode.item.unit}` : undefined}
      >
        {mode?.type === "move" && <StockMovementForm item={mode.item} movement={mode.movement} onDone={done} />}
      </Dialog>
      <Dialog
        open={mode?.type === "history"}
        onClose={() => setMode(null)}
        title={mode?.type === "history" ? `Riwayat ${mode.item.name}` : ""}
        description="20 pergerakan terakhir"
      >
        {mode?.type === "history" && <StockHistory item={mode.item} />}
      </Dialog>
      <Dialog
        open={mode?.type === "toggle"}
        onClose={() => setMode(null)}
        title={mode?.type === "toggle" && mode.item.isActive ? "Nonaktifkan item?" : "Aktifkan item?"}
        description={mode?.type === "toggle" ? mode.item.name : undefined}
      >
        {mode?.type === "toggle" && <ToggleStockForm item={mode.item} onDone={done} onCancel={() => setMode(null)} />}
      </Dialog>
    </div>
  );
}

"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { CorrectionConfirm, CorrectionWarning, ReasonField } from "@/components/corrections/correction-confirm";
import { Dialog } from "@/components/ui/dialog";
import { Field, FormMessage, Input, Select } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import { RupiahInput } from "@/components/ui/rupiah-input";
import type { ActionState } from "@/lib/action-state";
import { pastMonthWarning } from "@/lib/correction";
import { deleteTransaction, updateTransactionItem } from "@/lib/correction-actions";
import { formatRupiah, formatTime, todayJakarta } from "@/lib/format";
import type { DayTransaction } from "./day-data";

const smallBtn = "inline-flex min-h-11 items-center gap-1.5 rounded-chip bg-bg px-3 text-xs font-semibold hover:bg-line";

/** Super Admin only: buttons and dialogs to correct one transaction (rendered on /barber/transaksi). */
export function TransactionCorrection({ trx }: { trx: DayTransaction }) {
  const [mode, setMode] = useState<"item" | "delete" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const items = trx.items.filter((i) => i.id);
  const trxDate = todayJakarta(new Date(trx.trxAt));
  const today = todayJakarta();
  const past = pastMonthWarning([trxDate], today);
  const done = (m?: string) => {
    setMode(null);
    if (m) setNotice(m);
  };
  const label = `${trx.barberName} · ${formatTime(trx.trxAt)} · ${formatRupiah(trx.total)}`;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {items.length > 0 && (
          <button type="button" className={smallBtn} onClick={() => setMode("item")} aria-label={`Ubah item transaksi ${label}`}>
            <Pencil className="size-4" aria-hidden /> Ubah item
          </button>
        )}
        <button type="button" className={smallBtn} onClick={() => setMode("delete")} aria-label={`Hapus transaksi ${label}`}>
          <Trash2 className="size-4" aria-hidden /> Hapus
        </button>
      </div>
      {notice && <span className="sr-only" role="status">{notice}</span>}

      <Dialog open={mode === "delete"} onClose={() => setMode(null)} title="Hapus transaksi?" description={label}>
        <CorrectionConfirm
          summary={
            <ul className="flex flex-col gap-1 rounded-[14px] bg-bg p-3 text-sm">
              {trx.items.map((i, idx) => (
                <li key={idx} className="flex justify-between gap-3">
                  <span>
                    {i.qty > 1 ? `${i.qty}× ` : ""}
                    {i.name}
                  </span>
                  <span className="tabular-nums text-muted">
                    {formatRupiah(i.price * i.qty)} · komisi {formatRupiah(i.commission ?? 0)}
                  </span>
                </li>
              ))}
            </ul>
          }
          warnings={[
            past,
            "Transaksi dan semua itemnya dihapus. Bila berasal dari booking, booking kembali berstatus Dikonfirmasi. Foto bukti bayar tetap disimpan.",
          ]}
          confirmLabel="Hapus transaksi"
          danger
          onConfirm={(reason) => deleteTransaction({ id: trx.id, reason })}
          onDone={done}
        />
      </Dialog>

      <Dialog open={mode === "item"} onClose={() => setMode(null)} title="Ubah item transaksi" description={label}>
        <ItemForm trx={trx} past={past} onDone={done} />
      </Dialog>
    </>
  );
}

function ItemForm({ trx, past, onDone }: { trx: DayTransaction; past: string | null; onDone: (m?: string) => void }) {
  const items = trx.items.filter((i) => i.id);
  const [itemId, setItemId] = useState(items[0]?.id ?? "");
  const item = items.find((i) => i.id === itemId) ?? items[0];
  const [state, setState] = useState<ActionState>({});
  const [pending, startTransition] = useTransition();
  const err = state.fieldErrors ?? {};
  if (!item) return null;
  const catalogChanged = !item.flexible && item.catalogPrice !== undefined && item.catalogPrice !== item.price;

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(async () => {
          const res = await updateTransactionItem({
            itemId: item.id!,
            qty: String(fd.get("qty") ?? ""),
            price: item.flexible ? String(fd.get("price") ?? "") : undefined,
            reason: String(fd.get("reason") ?? ""),
          });
          if (res.ok) onDone(res.message);
          else setState(res);
        });
      }}
    >
      {items.length > 1 && (
        <Field label="Item" htmlFor="ci-item">
          <Select id="ci-item" value={itemId} onChange={(e) => setItemId(e.target.value)}>
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.qty}× {i.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <dl className="grid grid-cols-3 gap-2 rounded-[14px] bg-bg p-3 text-sm" aria-label="Nilai lama">
        <div>
          <dt className="text-xs text-muted">Jumlah lama</dt>
          <dd className="font-semibold tabular-nums">{item.qty}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Harga lama</dt>
          <dd className="font-semibold tabular-nums">{formatRupiah(item.price)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Komisi lama</dt>
          <dd className="font-semibold tabular-nums">{formatRupiah(item.commission ?? 0)}</dd>
        </div>
      </dl>
      <CorrectionWarning>
        {item.flexible
          ? "Layanan ini berharga fleksibel: harga bisa diubah. "
          : `Harga mengikuti harga katalog saat ini (${formatRupiah(item.catalogPrice ?? item.price)}). `}
        Komisi dihitung ulang dengan aturan bagi hasil tukang cukur saat ini, bukan aturan saat transaksi dibuat.
        {catalogChanged ? " Harga katalog sudah berbeda dari harga lama, jadi total transaksi ikut berubah." : ""}
      </CorrectionWarning>
      {past && <CorrectionWarning>{past}</CorrectionWarning>}
      {state.message && <FormMessage tone="error">{state.message}</FormMessage>}
      <div className="grid grid-cols-2 gap-3" key={item.id}>
        <Field label="Jumlah baru" htmlFor="ci-qty" error={err.qty}>
          <Input id="ci-qty" name="qty" type="number" inputMode="numeric" min={1} max={99} defaultValue={item.qty} aria-invalid={err.qty ? true : undefined} />
        </Field>
        {item.flexible && (
          <Field label="Harga baru" htmlFor="ci-price" error={err.price}>
            <RupiahInput id="ci-price" name="price" defaultValue={item.price} aria-invalid={err.price ? true : undefined} />
          </Field>
        )}
      </div>
      <ReasonField error={err.reason} />
      <PillButton type="submit" disabled={pending} className="w-full">
        {pending ? "Menyimpan…" : "Simpan koreksi"}
      </PillButton>
    </form>
  );
}

"use client";

import { ExternalLink, Pencil, Plus, Receipt, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CorrectionConfirm, CorrectionWarning, ReasonField } from "@/components/corrections/correction-confirm";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, FormMessage, Input, Select } from "@/components/ui/field";
import { PhotoCapture, releaseCapture, type CaptureState } from "@/components/ui/photo-capture";
import { PillButton } from "@/components/ui/pill-button";
import { RupiahInput } from "@/components/ui/rupiah-input";
import { formatDate, formatRupiah } from "@/lib/format";
import type { ActionState } from "@/lib/action-state";
import { pastMonthWarning } from "@/lib/correction";
import { deleteExpense, updateExpense } from "@/lib/correction-actions";
import { useFormAction } from "@/lib/use-form-action";

export type ExpenseRow = {
  id: string;
  date: string;
  amount: number;
  description: string | null;
  category: string;
  categoryId: string | null;
  by: string;
  receiptUrl: string | null;
  hasReceipt: boolean;
};

type Props = {
  rows: ExpenseRow[];
  categories: { id: string; name: string }[];
  receiptFolder: string;
  today: string;
  /** Earliest date allowed for kasir / admin kost (undefined = Super Admin). */
  minDate?: string;
  /** Server action for this business (saveBarberExpense or saveKostExpense). */
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  businessLabel: string;
  /** Super Admin: show Ubah / Hapus (corrections with a reason). */
  canCorrect?: boolean;
};

/** List plus an add form. Kasir and admin kost only add; the Super Admin can correct (Ubah / Hapus with a reason). */
export function ExpenseView({ rows, categories, receiptFolder, today, minDate, action, businessLabel, canCorrect = false }: Props) {
  const [open, setOpen] = useState(false);
  const [correcting, setCorrecting] = useState<{ kind: "edit" | "delete"; row: ExpenseRow } | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const total = rows.reduce((s, r) => s + r.amount, 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <Card tone="accent" className="flex-1 py-4">
          <p className="text-xs text-accent-ink/70">Total bulan ini · {rows.length} catatan</p>
          <p className="text-3xl font-semibold tabular-nums">{formatRupiah(total)}</p>
        </Card>
        <PillButton
          icon={<Plus className="size-4" aria-hidden />}
          onClick={() => {
            setNotice(null);
            setFormKey((k) => k + 1);
            setOpen(true);
          }}
          className="min-h-12"
        >
          Catat Pengeluaran
        </PillButton>
      </div>
      {notice && <FormMessage tone="success">{notice}</FormMessage>}

      {rows.length === 0 ? (
        <div className="rounded-card bg-surface p-5">
          <EmptyState icon={<Receipt className="size-6" aria-hidden />} title="Belum ada pengeluaran bulan ini" />
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 rounded-card bg-surface p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{r.category}</p>
                  <p className="text-xs text-muted">
                    {formatDate(`${r.date}T12:00:00+07:00`)} · {r.by}
                  </p>
                </div>
                <p className="shrink-0 text-lg font-semibold tabular-nums">{formatRupiah(r.amount)}</p>
              </div>
              {r.description && <p className="text-sm">{r.description}</p>}
              {r.hasReceipt &&
                (r.receiptUrl ? (
                  <a
                    href={r.receiptUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 w-fit items-center gap-1.5 rounded-chip bg-bg px-3 text-xs font-semibold hover:bg-line"
                  >
                    <ExternalLink className="size-4" aria-hidden /> Lihat nota
                  </a>
                ) : (
                  <span className="text-xs text-danger">Nota tidak bisa dimuat</span>
                ))}
              {canCorrect && (
                <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                  {(["edit", "delete"] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => {
                        setNotice(null);
                        setCorrecting({ kind, row: r });
                      }}
                      aria-label={`${kind === "edit" ? "Ubah" : "Hapus"} pengeluaran ${r.category} ${formatRupiah(r.amount)}`}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-chip bg-bg px-3 text-xs font-semibold hover:bg-line"
                    >
                      {kind === "edit" ? <Pencil className="size-4" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
                      {kind === "edit" ? "Ubah" : "Hapus"}
                    </button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={!!correcting}
        onClose={() => setCorrecting(null)}
        title={correcting?.kind === "edit" ? "Ubah pengeluaran" : "Hapus pengeluaran?"}
        description={correcting ? `${correcting.row.category} · ${formatDate(`${correcting.row.date}T12:00:00+07:00`)} · ${formatRupiah(correcting.row.amount)}` : undefined}
      >
        {correcting?.kind === "delete" && (
          <CorrectionConfirm
            key={correcting.row.id}
            warnings={[pastMonthWarning([correcting.row.date], today), "Foto nota tetap disimpan."]}
            confirmLabel="Hapus pengeluaran"
            danger
            onConfirm={(reason) => deleteExpense({ id: correcting.row.id, reason })}
            onDone={(m) => {
              setCorrecting(null);
              if (m) setNotice(m);
            }}
          />
        )}
        {correcting?.kind === "edit" && (
          <EditExpenseForm
            key={correcting.row.id}
            row={correcting.row}
            categories={categories}
            today={today}
            onDone={(m) => {
              setCorrecting(null);
              if (m) setNotice(m);
            }}
          />
        )}
      </Dialog>

      <Dialog open={open} onClose={() => setOpen(false)} title={`Catat pengeluaran ${businessLabel}`}>
        {open && (
          <ExpenseForm
            key={formKey}
            categories={categories}
            receiptFolder={receiptFolder}
            today={today}
            minDate={minDate}
            action={action}
            businessLabel={businessLabel}
            onDone={(m) => {
              setOpen(false);
              if (m) setNotice(m);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

function ExpenseForm({
  categories,
  receiptFolder,
  today,
  minDate,
  action,
  businessLabel,
  onDone,
}: Omit<Props, "rows"> & { onDone: (m?: string) => void }) {
  const [receipt, setReceipt] = useState<CaptureState>({ status: "idle" });
  const [state, onSubmit, pending] = useFormAction(action);
  const called = useRef(false);
  useEffect(() => {
    if (state.ok && !called.current) {
      called.current = true;
      releaseCapture(receipt);
      onDone(state.message);
    }
  }, [state, onDone, receipt]);
  const err = state.fieldErrors ?? {};
  const a = (k: string) => (err[k] ? { "aria-invalid": true, "aria-describedby": `e-${k}-error` } : {});

  if (categories.length === 0) {
    return <p className="text-sm text-muted">Belum ada kategori pengeluaran {businessLabel}. Minta Super Admin menambahkannya di Pengaturan.</p>;
  }
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <Field label="Kategori" htmlFor="e-category_id" error={err.category_id}>
        <Select id="e-category_id" name="category_id" defaultValue="" {...a("category_id")}>
          <option value="" disabled>
            Pilih kategori
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Jumlah" htmlFor="e-amount" error={err.amount}>
          <RupiahInput id="e-amount" name="amount" {...a("amount")} />
        </Field>
        <Field label="Tanggal" htmlFor="e-expense_date" error={err.expense_date} hint={minDate ? "Maks. 7 hari ke belakang" : undefined}>
          <Input id="e-expense_date" name="expense_date" type="date" defaultValue={today} max={today} min={minDate} {...a("expense_date")} />
        </Field>
      </div>
      <Field label="Keterangan (opsional)" htmlFor="e-description" error={err.description}>
        <Input id="e-description" name="description" maxLength={300} placeholder="Contoh: pomade 6 pcs" {...a("description")} />
      </Field>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Foto nota (opsional)</span>
        <PhotoCapture folder={receiptFolder} state={receipt} onChange={setReceipt} label="Foto nota" readyLabel="Nota siap" />
      </div>
      <input type="hidden" name="receipt_path" value={receipt.status === "ready" ? (receipt.path ?? "") : ""} />
      <PillButton type="submit" disabled={pending || receipt.status === "uploading"} className="mt-2 w-full">
        {pending ? "Menyimpan…" : "Simpan pengeluaran"}
      </PillButton>
    </form>
  );
}

/** Super Admin correction of one expense (correct_update_expense). The receipt photo is not changed. */
function EditExpenseForm({
  row,
  categories,
  today,
  onDone,
}: {
  row: ExpenseRow;
  categories: { id: string; name: string }[];
  today: string;
  onDone: (m?: string) => void;
}) {
  const [state, onSubmit, pending] = useFormAction(updateExpense);
  const [date, setDate] = useState(row.date);
  const called = useRef(false);
  useEffect(() => {
    if (state.ok && !called.current) {
      called.current = true;
      onDone(state.message);
    }
  }, [state, onDone]);
  const err = state.fieldErrors ?? {};
  const a = (k: string) => (err[k] ? { "aria-invalid": true, "aria-describedby": `x-${k}-error` } : {});
  // The current category stays selectable even if it was deactivated later.
  const options = row.categoryId && !categories.some((c) => c.id === row.categoryId) ? [{ id: row.categoryId, name: `${row.category} (nonaktif)` }, ...categories] : categories;
  const past = pastMonthWarning([row.date, date], today);

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="id" value={row.id} />
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <Field label="Kategori" htmlFor="x-category_id" error={err.category_id}>
        <Select id="x-category_id" name="category_id" defaultValue={row.categoryId ?? ""} {...a("category_id")}>
          {options.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Jumlah" htmlFor="x-amount" error={err.amount}>
          <RupiahInput id="x-amount" name="amount" defaultValue={row.amount} {...a("amount")} />
        </Field>
        <Field label="Tanggal" htmlFor="x-expense_date" error={err.expense_date}>
          <Input id="x-expense_date" name="expense_date" type="date" value={date} onChange={(e) => setDate(e.target.value)} max={today} {...a("expense_date")} />
        </Field>
      </div>
      <Field label="Keterangan (opsional)" htmlFor="x-description" error={err.description}>
        <Input id="x-description" name="description" maxLength={300} defaultValue={row.description ?? ""} {...a("description")} />
      </Field>
      {past && <CorrectionWarning>{past}</CorrectionWarning>}
      <ReasonField id="x-reason" error={err.reason} />
      <PillButton type="submit" disabled={pending} className="mt-2 w-full">
        {pending ? "Menyimpan…" : "Simpan koreksi"}
      </PillButton>
    </form>
  );
}

"use client";

import { Ban, ExternalLink, MessageCircle, ReceiptText, Trash2, Wallet } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CorrectionConfirm } from "@/components/corrections/correction-confirm";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, FormMessage, Input, Select } from "@/components/ui/field";
import { PhotoCapture, releaseCapture, type CaptureState } from "@/components/ui/photo-capture";
import { PillButton } from "@/components/ui/pill-button";
import { RupiahInput } from "@/components/ui/rupiah-input";
import { StatusDot } from "@/components/ui/status-dot";
import { waMessageLink } from "@/lib/booking";
import { cx } from "@/lib/cx";
import { formatDate, formatRupiah } from "@/lib/format";
import { INVOICE_STATUS } from "@/lib/kost";
import { pastMonthWarning } from "@/lib/correction";
import { cancelRentInvoice, deleteRentInvoice, deleteRentPayment } from "@/lib/correction-actions";
import { useFormAction } from "@/lib/use-form-action";
import { savePayment } from "./invoice-actions";
import type { InvoiceRow, PaymentRow, PayMethod } from "./invoice-data";

type Correcting =
  | { kind: "payment"; invoice: InvoiceRow; payment: PaymentRow }
  | { kind: "cancel" | "delete"; invoice: InvoiceRow };

const d = (iso: string) => formatDate(`${iso}T12:00:00+07:00`);

function reminderText(inv: InvoiceRow) {
  return (
    `Halo ${inv.tenantName}, pengingat tagihan kost kamar ${inv.roomNumber} periode ${d(inv.periodStart)} - ${d(inv.periodEnd)} ` +
    `sebesar ${formatRupiah(inv.remaining)}` +
    (inv.overdue ? `, sudah lewat jatuh tempo ${d(inv.dueDate)}.` : `, jatuh tempo ${d(inv.dueDate)}.`) +
    " Terima kasih."
  );
}

type Props = {
  invoices: InvoiceRow[];
  methods: PayMethod[];
  proofFolder: string;
  today: string;
  /** Earliest payment date for admin kost (undefined = Super Admin). */
  minDate?: string;
  /** Show tenant + room on each card (list page) or not (tenant page). */
  showTenant?: boolean;
  emptyTitle?: string;
  /** Super Admin: show correction actions (delete payment, cancel or delete an unpaid invoice). */
  canCorrect?: boolean;
};

export function InvoiceList({
  invoices,
  methods,
  proofFolder,
  today,
  minDate,
  showTenant = true,
  emptyTitle = "Belum ada tagihan",
  canCorrect = false,
}: Props) {
  const [paying, setPaying] = useState<InvoiceRow | null>(null);
  const [correcting, setCorrecting] = useState<Correcting | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  if (invoices.length === 0) {
    return <EmptyState icon={<ReceiptText className="size-6" aria-hidden />} title={emptyTitle} />;
  }
  return (
    <div className="flex flex-col gap-3">
      {notice && <FormMessage tone="success">{notice}</FormMessage>}
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {invoices.map((inv) => {
          const st = INVOICE_STATUS[inv.status];
          return (
            <li key={inv.id} className={cx("flex flex-col gap-3 rounded-card p-5", inv.overdue ? "bg-accent text-accent-ink" : "bg-surface")}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  {showTenant && (
                    <Link href={`/kost/kamar/${inv.roomId}`} className="block truncate font-semibold underline-offset-2 hover:underline">
                      Kamar {inv.roomNumber} · {inv.tenantName}
                    </Link>
                  )}
                  <p className={cx("text-sm", showTenant ? "text-xs" : "font-semibold")}>
                    {d(inv.periodStart)} - {d(inv.periodEnd)}
                  </p>
                  <p className={cx("text-xs", inv.overdue ? "" : "text-muted")}>Jatuh tempo {d(inv.dueDate)}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <StatusDot tone={st.tone} label={st.label} className="text-xs" />
                  {inv.overdue && <span className="rounded-chip bg-surface-dark px-2 py-0.5 text-xs font-semibold text-white">Telat</span>}
                </div>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-sm">
                <div>
                  <dt className={cx("text-xs", inv.overdue ? "" : "text-muted")}>Tagihan</dt>
                  <dd className="font-semibold tabular-nums">{formatRupiah(inv.amount)}</dd>
                </div>
                <div>
                  <dt className={cx("text-xs", inv.overdue ? "" : "text-muted")}>Terbayar</dt>
                  <dd className="font-semibold tabular-nums">{formatRupiah(inv.paid)}</dd>
                </div>
                <div>
                  <dt className={cx("text-xs", inv.overdue ? "" : "text-muted")}>Sisa</dt>
                  <dd className="font-semibold tabular-nums">{formatRupiah(inv.remaining)}</dd>
                </div>
              </dl>
              {inv.payments.length > 0 && (
                <ul className="flex flex-col gap-1 rounded-[14px] bg-bg/70 p-3 text-xs text-ink" aria-label="Riwayat pembayaran">
                  {inv.payments.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {d(p.date)} · {p.method}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="font-semibold tabular-nums">{formatRupiah(p.amount)}</span>
                        {p.hasProof &&
                          (p.proofUrl ? (
                            <a href={p.proofUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-8 items-center gap-1 font-semibold underline-offset-2 hover:underline">
                              <ExternalLink className="size-3.5" aria-hidden /> Bukti
                            </a>
                          ) : (
                            <span className="text-danger">Bukti tidak bisa dimuat</span>
                          ))}
                        {canCorrect && (
                          <button
                            type="button"
                            onClick={() => {
                              setNotice(null);
                              setCorrecting({ kind: "payment", invoice: inv, payment: p });
                            }}
                            aria-label={`Hapus pembayaran ${formatRupiah(p.amount)} tanggal ${d(p.date)}`}
                            className="inline-flex size-8 items-center justify-center rounded-full hover:bg-line"
                          >
                            <Trash2 className="size-3.5" aria-hidden />
                          </button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {canCorrect && inv.payments.length === 0 && (
                <div className="flex flex-wrap gap-2 border-t border-line/60 pt-3 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setNotice(null);
                      setCorrecting({ kind: "cancel", invoice: inv });
                    }}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-chip bg-bg px-3 font-semibold text-ink hover:bg-line"
                  >
                    <Ban className="size-4" aria-hidden /> Batalkan tagihan
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNotice(null);
                      setCorrecting({ kind: "delete", invoice: inv });
                    }}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-chip bg-bg px-3 font-semibold text-ink hover:bg-line"
                  >
                    <Trash2 className="size-4" aria-hidden /> Hapus tagihan
                  </button>
                </div>
              )}
              {inv.remaining > 0 && (
                <div className="flex flex-wrap gap-2">
                  <PillButton
                    icon={<Wallet className="size-4" aria-hidden />}
                    onClick={() => {
                      setNotice(null);
                      setFormKey((k) => k + 1);
                      setPaying(inv);
                    }}
                  >
                    Catat bayar
                  </PillButton>
                  {inv.phone && (
                    <PillButton
                      variant="secondary"
                      href={waMessageLink(inv.phone, reminderText(inv))}
                      target="_blank"
                      rel="noopener noreferrer"
                      icon={<MessageCircle className="size-4" aria-hidden />}
                      className={inv.overdue ? "" : "bg-bg"}
                    >
                      Ingatkan via WhatsApp
                    </PillButton>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <Dialog
        open={!!correcting}
        onClose={() => setCorrecting(null)}
        title={correcting?.kind === "payment" ? "Hapus pembayaran?" : correcting?.kind === "cancel" ? "Batalkan tagihan?" : "Hapus tagihan?"}
        description={correcting ? `Kamar ${correcting.invoice.roomNumber} · ${correcting.invoice.tenantName} · ${d(correcting.invoice.periodStart)} - ${d(correcting.invoice.periodEnd)}` : undefined}
      >
        {correcting && (
          <CorrectionConfirm
            key={correcting.kind + correcting.invoice.id}
            summary={
              <p className="rounded-[14px] bg-bg p-3 text-sm">
                {correcting.kind === "payment"
                  ? `Pembayaran ${formatRupiah(correcting.payment.amount)} tanggal ${d(correcting.payment.date)} (${correcting.payment.method}).`
                  : `Tagihan ${formatRupiah(correcting.invoice.amount)}, jatuh tempo ${d(correcting.invoice.dueDate)}, belum ada pembayaran.`}
              </p>
            }
            warnings={
              correcting.kind === "payment"
                ? [
                    pastMonthWarning([correcting.payment.date], today),
                    "Status tagihan dihitung ulang dari pembayaran yang tersisa. Foto bukti bayar tetap disimpan.",
                  ]
                : correcting.kind === "cancel"
                  ? [
                      pastMonthWarning([correcting.invoice.periodStart], today),
                      "Tagihan tetap tersimpan sebagai batal, tidak dihitung sebagai belum lunas atau telat, tidak bisa dibayar, dan tidak dibuat ulang.",
                    ]
                  : [
                      pastMonthWarning([correcting.invoice.periodStart], today),
                      "Bila periodenya masih dalam masa kontrak penghuni aktif, tagihan ini akan dibuat lagi saat \u201cBuat tagihan jatuh tempo\u201d. Pakai Batalkan agar tidak dibuat ulang.",
                    ]
            }
            confirmLabel={correcting.kind === "payment" ? "Hapus pembayaran" : correcting.kind === "cancel" ? "Batalkan tagihan" : "Hapus tagihan"}
            danger={correcting.kind !== "cancel"}
            onConfirm={(reason) =>
              correcting.kind === "payment"
                ? deleteRentPayment({ id: correcting.payment.id, reason })
                : correcting.kind === "cancel"
                  ? cancelRentInvoice({ id: correcting.invoice.id, reason })
                  : deleteRentInvoice({ id: correcting.invoice.id, reason })
            }
            onDone={(m) => {
              setCorrecting(null);
              if (m) setNotice(m);
            }}
          />
        )}
      </Dialog>
      <Dialog
        open={!!paying}
        onClose={() => setPaying(null)}
        title="Catat pembayaran"
        description={paying ? `Kamar ${paying.roomNumber} · ${paying.tenantName} · sisa ${formatRupiah(paying.remaining)}` : undefined}
      >
        {paying && (
          <PayForm
            key={formKey}
            invoice={paying}
            methods={methods}
            proofFolder={proofFolder}
            today={today}
            minDate={minDate}
            onDone={(m) => {
              setPaying(null);
              if (m) setNotice(m);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

function PayForm({
  invoice,
  methods,
  proofFolder,
  today,
  minDate,
  onDone,
}: {
  invoice: InvoiceRow;
  methods: PayMethod[];
  proofFolder: string;
  today: string;
  minDate?: string;
  onDone: (m?: string) => void;
}) {
  const [proof, setProof] = useState<CaptureState>({ status: "idle" });
  const [methodId, setMethodId] = useState("");
  const [state, onSubmit, pending] = useFormAction(savePayment);
  const called = useRef(false);
  useEffect(() => {
    if (state.ok && !called.current) {
      called.current = true;
      releaseCapture(proof);
      onDone(state.message);
    }
  }, [state, onDone, proof]);
  const err = state.fieldErrors ?? {};
  const a = (k: string) => (err[k] ? { "aria-invalid": true, "aria-describedby": `p-${k}-error` } : {});
  const needsProof = !!methods.find((m) => m.id === methodId)?.requiresProof;

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="invoice_id" value={invoice.id} />
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Jumlah" htmlFor="p-amount" error={err.amount} hint="Bawaan: sisa tagihan">
          <RupiahInput id="p-amount" name="amount" defaultValue={invoice.remaining} {...a("amount")} />
        </Field>
        <Field label="Tanggal bayar" htmlFor="p-paid_at" error={err.paid_at} hint={minDate ? "Maks. 7 hari ke belakang" : undefined}>
          <Input id="p-paid_at" name="paid_at" type="date" defaultValue={today} max={today} min={minDate} {...a("paid_at")} />
        </Field>
      </div>
      <Field label="Metode pembayaran" htmlFor="p-payment_method_id" error={err.payment_method_id}>
        <Select id="p-payment_method_id" name="payment_method_id" value={methodId} onChange={(e) => setMethodId(e.target.value)} {...a("payment_method_id")}>
          <option value="" disabled>
            Pilih metode
          </option>
          {methods.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
              {m.requiresProof ? " (wajib bukti)" : ""}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Foto bukti bayar {needsProof ? "(wajib)" : "(opsional)"}</span>
        <PhotoCapture folder={proofFolder} state={proof} onChange={setProof} label="Foto bukti bayar" readyLabel="Bukti siap" />
      </div>
      <input type="hidden" name="proof_path" value={proof.status === "ready" ? (proof.path ?? "") : ""} />
      <Field label="Catatan (opsional)" htmlFor="p-notes" error={err.notes}>
        <Input id="p-notes" name="notes" maxLength={300} {...a("notes")} />
      </Field>
      <PillButton
        type="submit"
        disabled={pending || proof.status === "uploading" || (needsProof && proof.status !== "ready")}
        className="mt-2 w-full"
      >
        {pending ? "Menyimpan…" : needsProof && proof.status !== "ready" ? "Ambil foto bukti dulu" : "Simpan pembayaran"}
      </PillButton>
    </form>
  );
}

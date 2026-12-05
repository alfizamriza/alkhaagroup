"use client";

import { CalendarClock, Check, CircleSlash, MessageCircle, ReceiptText, X } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { Chip } from "@/components/ui/chip";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { FormMessage } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import { StatusDot } from "@/components/ui/status-dot";
import type { ActionState } from "@/lib/action-state";
import { BOOKING_NEXT, BOOKING_STATUS, canConvert, waLink, type BookingStatus } from "@/lib/booking";
import { cx } from "@/lib/cx";
import { changeBookingStatus } from "./actions";

export type BookingRow = {
  id: string;
  customerName: string;
  phone: string;
  time: string;
  status: BookingStatus;
  notes: string | null;
  transactionId: string | null;
  serviceName: string;
  /** null = customer did not choose a barber. */
  barberName: string | null;
};

type Pending = { row: BookingRow; status: Exclude<BookingStatus, "menunggu"> } | null;

const ACTION_LABEL: Record<Exclude<BookingStatus, "menunggu">, string> = {
  dikonfirmasi: "Konfirmasi",
  selesai: "Selesai",
  ditolak: "Tolak",
  batal: "Batal",
};
const CONFIRM_TEXT: Record<Exclude<BookingStatus, "menunggu">, string> = {
  dikonfirmasi: "Pelanggan akan dilayani pada jam ini.",
  selesai: "Tandai selesai tanpa membuat transaksi kasir. Untuk mencatat pembayaran, pakai \"Jadikan transaksi\".",
  ditolak: "Booking ditolak oleh barbershop. Status ini tidak bisa diubah lagi.",
  batal: "Booking dibatalkan (mis. pelanggan berhalangan). Status ini tidak bisa diubah lagi.",
};

const FILTERS: { value: "semua" | BookingStatus; label: string }[] = [
  { value: "semua", label: "Semua" },
  { value: "menunggu", label: "Menunggu" },
  { value: "dikonfirmasi", label: "Dikonfirmasi" },
  { value: "selesai", label: "Selesai" },
  { value: "ditolak", label: "Ditolak" },
  { value: "batal", label: "Batal" },
];

export function BookingView({ rows }: { rows: BookingRow[] }) {
  const [filter, setFilter] = useState<"semua" | BookingStatus>("semua");
  const [pending, setPending] = useState<Pending>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const count = (s: "semua" | BookingStatus) => (s === "semua" ? rows.length : rows.filter((r) => r.status === s).length);
  const visible = filter === "semua" ? rows : rows.filter((r) => r.status === filter);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {notice && <FormMessage tone="success">{notice}</FormMessage>}
      <div role="group" aria-label="Filter status booking" className="flex min-w-0 gap-2 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <Chip
            key={f.value}
            selected={filter === f.value}
            tone={f.value === "semua" ? undefined : BOOKING_STATUS[f.value].tone}
            className="shrink-0"
            onClick={() => setFilter(f.value)}
          >
            {f.label} <span className="tabular-nums opacity-70">{count(f.value)}</span>
          </Chip>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-card bg-surface p-5">
          <EmptyState
            icon={<CalendarClock className="size-6" aria-hidden />}
            title={rows.length === 0 ? "Tidak ada booking pada tanggal ini" : "Tidak ada booking dengan status ini"}
          />
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {visible.map((b, i) => {
            const st = BOOKING_STATUS[b.status];
            const highlighted = i === 0 && (b.status === "menunggu" || b.status === "dikonfirmasi");
            const sub = highlighted ? "text-accent-ink/70" : "text-muted";
            return (
              <li key={b.id} className={cx("flex flex-col gap-4 rounded-card p-5", highlighted ? "bg-accent text-accent-ink" : "bg-surface")}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold">{b.customerName}</p>
                    <a
                      href={waLink(b.phone)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cx("inline-flex min-h-11 items-center gap-1.5 text-sm font-medium underline-offset-2 hover:underline", sub)}
                    >
                      <MessageCircle className="size-4" aria-hidden /> {b.phone}
                    </a>
                  </div>
                  <p className="shrink-0 text-3xl font-semibold tabular-nums tracking-tight">{b.time}</p>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                  <dt className={sub}>Layanan</dt>
                  <dd className="font-medium">{b.serviceName}</dd>
                  <dt className={sub}>Tukang cukur</dt>
                  <dd className="font-medium">{b.barberName ?? "Bebas"}</dd>
                  {b.notes && (
                    <>
                      <dt className={sub}>Catatan</dt>
                      <dd>{b.notes}</dd>
                    </>
                  )}
                </dl>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusDot tone={st.tone} label={b.transactionId ? `${st.label} · sudah jadi transaksi` : st.label} />
                </div>
                {(BOOKING_NEXT[b.status].length > 0 || canConvert(b.status, b.transactionId)) && (
                  <div className="flex flex-wrap gap-2 border-t border-black/10 pt-4">
                    {canConvert(b.status, b.transactionId) && (
                      <PillButton href={`/barber/kasir?booking=${b.id}`} icon={<ReceiptText className="size-4" aria-hidden />}>
                        Jadikan transaksi
                      </PillButton>
                    )}
                    {BOOKING_NEXT[b.status].map((s) => {
                      const next = s as Exclude<BookingStatus, "menunggu">;
                      const Icon = next === "dikonfirmasi" || next === "selesai" ? Check : next === "ditolak" ? X : CircleSlash;
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() => {
                            setNotice(null);
                            setPending({ row: b, status: next });
                          }}
                          className={cx(
                            "inline-flex min-h-11 items-center gap-1.5 rounded-chip px-4 text-sm font-semibold",
                            highlighted ? "bg-white/60 hover:bg-white" : "bg-bg hover:bg-line",
                          )}
                        >
                          <Icon className="size-4" aria-hidden /> {ACTION_LABEL[next]}
                        </button>
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={!!pending}
        onClose={() => setPending(null)}
        title={pending ? `${ACTION_LABEL[pending.status]} booking?` : ""}
        description={pending ? `${pending.row.customerName} · ${pending.row.time} · ${pending.row.serviceName}` : undefined}
      >
        {pending && (
          <StatusForm
            pending={pending}
            onCancel={() => setPending(null)}
            onDone={(m) => {
              setPending(null);
              if (m) setNotice(m);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

function StatusForm({
  pending,
  onCancel,
  onDone,
}: {
  pending: NonNullable<Pending>;
  onCancel: () => void;
  onDone: (m?: string) => void;
}) {
  const [state, action, busy] = useActionState<ActionState, FormData>(changeBookingStatus, {});
  const called = useRef(false);
  useEffect(() => {
    if (state.ok && !called.current) {
      called.current = true;
      onDone(state.message);
    }
  }, [state, onDone]);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={pending.row.id} />
      <input type="hidden" name="status" value={pending.status} />
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <p className="text-sm text-muted">{CONFIRM_TEXT[pending.status]}</p>
      <div className="flex gap-2">
        <PillButton variant="secondary" className="flex-1 bg-bg" onClick={onCancel}>
          Kembali
        </PillButton>
        <PillButton type="submit" disabled={busy} className="flex-1">
          {busy ? "Memproses…" : ACTION_LABEL[pending.status]}
        </PillButton>
      </div>
    </form>
  );
}

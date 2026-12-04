import { ExternalLink, Receipt } from "lucide-react";
import type { ReactNode } from "react";
import { Card, SectionTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatRupiah, formatTime } from "@/lib/format";
import type { DayRecap, DayTransaction } from "./day-data";

/** Recap per barber. Commission column only when the recap carries it (Super Admin). */
export function DayRecapCard({ recap, title }: { recap: DayRecap; title: string }) {
  const showCommission = recap.commission !== undefined;
  return (
    <Card className="flex flex-col gap-4">
      <SectionTitle subtitle={`${recap.count} transaksi`}>{title}</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-[18px] bg-accent p-4 text-accent-ink">
          <p className="text-xs text-accent-ink/70">Total pemasukan</p>
          <p className="text-2xl font-semibold tabular-nums">{formatRupiah(recap.total)}</p>
        </div>
        <div className="rounded-[18px] bg-bg p-4">
          <p className="text-xs text-muted">{showCommission ? "Total komisi" : "Jumlah transaksi"}</p>
          <p className="text-2xl font-semibold tabular-nums">
            {showCommission ? formatRupiah(recap.commission) : recap.count}
          </p>
        </div>
      </div>
      {recap.perBarber.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="Rekap per tukang cukur">
          {recap.perBarber.map((b) => (
            <li key={b.barberId} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[18px] bg-bg px-4 py-3 text-sm">
              <span className="min-w-0 flex-1 font-semibold">{b.barberName}</span>
              <span className="text-muted">{b.count} trx</span>
              <span className="font-semibold tabular-nums">{formatRupiah(b.total)}</span>
              {showCommission && (
                <span className="w-full text-right text-xs text-muted tabular-nums sm:w-auto">komisi {formatRupiah(b.commission)}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Transaction list. Read-only for the kasir (CLAUDE.md rule 4); the Super Admin page passes correction actions. */
export function DayTransactionList({
  rows,
  proofUrls,
  emptyText,
  actions,
}: {
  rows: DayTransaction[];
  /** Signed URLs by proof path (Super Admin page only). */
  proofUrls?: Record<string, string>;
  emptyText: string;
  /** Super Admin only: correction buttons per transaction. */
  actions?: (t: DayTransaction) => ReactNode;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-card bg-surface p-5">
        <EmptyState icon={<Receipt className="size-6" aria-hidden />} title={emptyText} />
      </div>
    );
  }
  return (
    <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
      {rows.map((t) => {
        const proofUrl = t.proofPath ? proofUrls?.[t.proofPath] : undefined;
        const commission = t.items.some((i) => i.commission !== undefined)
          ? t.items.reduce((s, i) => s + (i.commission ?? 0), 0)
          : undefined;
        return (
          <li key={t.id} className="flex flex-col gap-3 rounded-card bg-surface p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold">{t.barberName}</p>
                <p className="text-xs text-muted">
                  {formatTime(t.trxAt)} · {t.paymentName}
                  {t.customerName ? ` · ${t.customerName}` : ""}
                  {t.cashierName ? ` · kasir ${t.cashierName}` : ""}
                </p>
              </div>
              <p className="shrink-0 text-lg font-semibold tabular-nums">{formatRupiah(t.total)}</p>
            </div>
            <ul className="flex flex-col gap-1 text-sm">
              {t.items.map((i, idx) => (
                <li key={idx} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate">
                    {i.qty > 1 ? `${i.qty}× ` : ""}
                    {i.name}
                  </span>
                  <span className="shrink-0 tabular-nums text-muted">{formatRupiah(i.price * i.qty)}</span>
                </li>
              ))}
            </ul>
            {(commission !== undefined || t.proofPath || actions) && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs">
                {commission !== undefined && <span className="text-muted">Komisi {formatRupiah(commission)}</span>}
                {t.proofPath &&
                  (proofUrl ? (
                    <a
                      href={proofUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-chip bg-bg px-3 font-semibold hover:bg-line"
                    >
                      <ExternalLink className="size-4" aria-hidden /> Lihat bukti bayar
                    </a>
                  ) : (
                    <span className="text-danger">Bukti tidak bisa dimuat</span>
                  ))}
                {actions?.(t)}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

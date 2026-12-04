import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { requireRole } from "@/lib/auth/session";
import { isIsoDate } from "@/lib/barber-day";
import { formatDateLong, todayJakarta } from "@/lib/format";
import { MEDIA_BUCKET } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { BarberTabs } from "../barber-tabs";
import { loadDayTransactions, recapOf } from "../day-data";
import { DayRecapCard, DayTransactionList } from "../day-view";
import { TransactionCorrection } from "../transaction-correction";

export const metadata: Metadata = { title: "Semua Transaksi · Alkhaa Group" };

const PROOF_URL_SECONDS = 600;

function shiftDate(date: string, days: number) {
  const d = new Date(`${date}T12:00:00+07:00`);
  d.setUTCDate(d.getUTCDate() + days);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
}

/** Super Admin: transactions of any day, with commission, payment proof and corrections. */
export default async function TransactionsPage({ searchParams }: PageProps<"/barber/transaksi">) {
  const profile = await requireRole("super_admin");
  const sp = await searchParams;
  const today = todayJakarta();
  const date = isIsoDate(sp.tanggal) ? sp.tanggal : today;
  const rows = await loadDayTransactions(date, true);

  // Private bucket: short-lived signed URLs, generated on the server per request.
  const paths = rows.map((r) => r.proofPath).filter((p): p is string => !!p);
  const proofUrls: Record<string, string> = {};
  if (paths.length) {
    const supabase = await createClient();
    const { data } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrls(paths, PROOF_URL_SECONDS);
    for (const s of data ?? []) if (s.path && s.signedUrl) proofUrls[s.path] = s.signedUrl;
  }

  const nav = "inline-flex size-11 items-center justify-center rounded-full bg-surface hover:bg-white/70";
  return (
    <div className="flex flex-col gap-6">
      <BarberTabs role={profile.role} current="/barber/transaksi" />
      <PageHeader
        title="Semua Transaksi"
        eyebrow={<span className="text-sm text-muted">{formatDateLong(`${date}T12:00:00+07:00`)}</span>}
        action={
          <form method="get" className="flex items-center gap-2">
            <Link href={`/barber/transaksi?tanggal=${shiftDate(date, -1)}`} className={nav} aria-label="Hari sebelumnya">
              <ChevronLeft className="size-4" aria-hidden />
            </Link>
            <label className="sr-only" htmlFor="tanggal">
              Tanggal
            </label>
            <input
              id="tanggal"
              name="tanggal"
              type="date"
              defaultValue={date}
              max={today}
              className="min-h-11 rounded-chip bg-surface px-4 text-sm outline-none focus:ring-2 focus:ring-ink"
            />
            <button type="submit" className="inline-flex min-h-11 items-center rounded-chip bg-surface-dark px-4 text-sm font-semibold text-white">
              Tampilkan
            </button>
            {date < today && (
              <Link href={`/barber/transaksi?tanggal=${shiftDate(date, 1)}`} className={nav} aria-label="Hari berikutnya">
                <ChevronRight className="size-4" aria-hidden />
              </Link>
            )}
          </form>
        }
      />
      <p className="text-xs text-muted">
        Koreksi (ubah item atau hapus) wajib disertai alasan dan tercatat di laporan serta log aktivitas.
      </p>
      <div className="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
        <DayRecapCard recap={recapOf(rows, true)} title={date === today ? "Rekap hari ini" : "Rekap"} />
        <DayTransactionList
          rows={rows}
          proofUrls={proofUrls}
          emptyText="Tidak ada transaksi pada tanggal ini"
          actions={(t) => <TransactionCorrection trx={t} />}
        />
      </div>
    </div>
  );
}

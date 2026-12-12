import { Cake, FileSpreadsheet, Search, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { StatNumber } from "@/components/ui/stat-number";
import { StatusDot } from "@/components/ui/status-dot";
import { requireRole } from "@/lib/auth/session";
import { contactStatus, daysAgoLabel, formatPhone, isSegment, SEGMENTS, WINBACK_DAY_OPTIONS, type Segment } from "@/lib/customer";
import { cx } from "@/lib/cx";
import { formatDate, formatRupiah } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { BarberTabs } from "../barber-tabs";
import { AddCustomerButton } from "./add-customer-button";

export const metadata: Metadata = { title: "Pelanggan · Alkhaa Group" };

const PAGE_SIZE = 30;

type Counts = { semua: number; belum_balik: number; setia: number; sekali: number; ulang_tahun: number; tanpa_izin: number; days: number; loyal: number };

export default async function PelangganPage({ searchParams }: PageProps<"/barber/pelanggan">) {
  const profile = await requireRole("super_admin", "kasir_barber");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 40) : "";
  const segment: Segment = isSegment(sp.segmen) ? sp.segmen : "semua";
  const dayParam = Number(sp.hari);
  const page = Math.max(1, Math.min(1000, Number(sp.hal) || 1));

  const supabase = await createClient();
  const countsRes = await supabase.rpc("customer_segment_counts", {});
  if (countsRes.error) throw new Error("Gagal memuat ringkasan pelanggan.");
  const counts = countsRes.data as unknown as Counts;
  const usesDays = segment === "belum_balik" || segment === "sekali";
  const days = usesDays && Number.isInteger(dayParam) && dayParam >= 1 && dayParam <= 3650 ? dayParam : counts.days;

  const [listRes, segCountsRes] = await Promise.all([
    supabase.rpc("customer_list", {
      p_search: q || undefined,
      p_segment: segment,
      p_days: usesDays ? days : undefined,
      p_limit: PAGE_SIZE,
      p_offset: (page - 1) * PAGE_SIZE,
    }),
    // Counts for the chosen win-back threshold (the header shows the default threshold).
    usesDays && days !== counts.days ? supabase.rpc("customer_segment_counts", { p_days: days }) : Promise.resolve(null),
  ]);
  if (listRes.error) throw new Error("Gagal memuat daftar pelanggan.");
  const rows = listRes.data ?? [];
  const total = Number(rows[0]?.total_count ?? 0);
  const chipCounts = (segCountsRes?.data as unknown as Counts | undefined) ?? counts;

  const href = (over: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    const merged = { q: q || null, segmen: segment === "semua" ? null : segment, hari: usesDays && days !== counts.days ? days : null, ...over };
    for (const [k, v] of Object.entries(merged)) if (v !== null && v !== "") p.set(k, String(v));
    const s = p.toString();
    return `/barber/pelanggan${s ? `?${s}` : ""}`;
  };
  const chip = (on: boolean) =>
    cx(
      "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-chip px-4 text-sm font-medium transition",
      on ? "bg-surface-dark text-white" : "bg-surface hover:bg-white/70",
    );

  return (
    <div className="flex flex-col gap-6">
      <BarberTabs role={profile.role} current="/barber/pelanggan" />
      <PageHeader
        title="Pelanggan"
        action={
          <div className="flex flex-wrap gap-2">
            <AddCustomerButton />
            {profile.role === "super_admin" && (
              <a
                href={`/api/pelanggan/excel${href({ hal: null }).replace("/barber/pelanggan", "")}`}
                download
                className="inline-flex min-h-11 items-center gap-2 rounded-chip bg-surface px-5 text-sm font-semibold hover:bg-white/70"
              >
                <FileSpreadsheet className="size-4" aria-hidden /> Export Excel
              </a>
            )}
          </div>
        }
        stats={
          <>
            <StatNumber value={String(counts.semua)} label="Pelanggan" />
            <StatNumber value={String(counts.belum_balik)} label={`Belum balik > ${counts.days} hari`} tone="warn" />
            <StatNumber value={String(counts.setia)} label={`Setia (≥ ${counts.loyal} kunjungan)`} tone="ok" />
          </>
        }
      />

      <div className="flex flex-col gap-3">
        <form method="get" role="search" className="flex min-w-0 gap-2">
          {segment !== "semua" && <input type="hidden" name="segmen" value={segment} />}
          {usesDays && days !== counts.days && <input type="hidden" name="hari" value={days} />}
          <label htmlFor="cari-pelanggan" className="sr-only">
            Cari nama atau nomor
          </label>
          <input
            id="cari-pelanggan"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Cari nama atau nomor WhatsApp"
            maxLength={40}
            className="min-h-11 min-w-0 flex-1 rounded-chip bg-surface px-4 text-sm outline-none focus:ring-2 focus:ring-ink sm:max-w-sm"
          />
          <button type="submit" aria-label="Cari" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-dark text-white">
            <Search className="size-4" aria-hidden />
          </button>
        </form>
        <nav aria-label="Segmen pelanggan" className="flex gap-2 overflow-x-auto pb-1">
          {SEGMENTS.map((s) => (
            <Link key={s.value} href={href({ segmen: s.value === "semua" ? null : s.value, hari: null, hal: null })} aria-current={segment === s.value ? "page" : undefined} className={chip(segment === s.value)}>
              {s.label}
              <span className={cx("tabular-nums", segment === s.value ? "text-white/70" : "text-muted")}>{chipCounts[s.value]}</span>
            </Link>
          ))}
        </nav>
        {usesDays && (
          <nav aria-label="Lama tidak datang" className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted">Tidak datang lebih dari</span>
            {[...new Set([counts.days, ...WINBACK_DAY_OPTIONS])].sort((a, b) => a - b).map((d) => (
              <Link key={d} href={href({ hari: d === counts.days ? null : d, hal: null })} aria-current={days === d ? "page" : undefined} className={chip(days === d)}>
                {d} hari
              </Link>
            ))}
          </nav>
        )}
        {segment !== "semua" && (
          <p className="text-xs text-muted">Hanya pelanggan yang setuju dihubungi. {counts.tanpa_izin} pelanggan tidak ditampilkan di segmen karena belum setuju atau tidak mau dihubungi.</p>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-card bg-surface p-6">
          <EmptyState
            icon={<UsersRound className="size-6" aria-hidden />}
            title={q ? "Pelanggan tidak ditemukan" : segment === "semua" ? "Belum ada pelanggan" : "Tidak ada pelanggan di segmen ini"}
            description={segment === "semua" && !q ? "Tambahkan pelanggan di sini atau langsung dari kasir saat transaksi." : undefined}
          />
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => {
            const status = contactStatus({ marketing_consent: r.marketing_consent, opt_out_at: r.opt_out_at });
            return (
              <li key={r.id}>
                <Link href={`/barber/pelanggan/${r.id}`} className="flex h-full flex-col gap-3 rounded-card bg-surface p-5 transition hover:bg-white/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{r.name}</p>
                      <p className="text-sm text-muted tabular-nums">{formatPhone(r.phone)}</p>
                    </div>
                    {segment === "ulang_tahun" && r.birth_date && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-chip bg-accent px-2.5 py-1 text-xs font-semibold text-accent-ink">
                        <Cake className="size-3.5" aria-hidden /> {formatDate(`${r.birth_date}T12:00:00+07:00`).replace(/ \d{4}$/, "")}
                      </span>
                    )}
                  </div>
                  <dl className="grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted">Terakhir</dt>
                      <dd className="font-medium">{daysAgoLabel(r.days_since_last_visit)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Kunjungan</dt>
                      <dd className="font-medium tabular-nums">{r.visit_count}×</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Belanja</dt>
                      <dd className="font-medium tabular-nums">{formatRupiah(r.total_spent)}</dd>
                    </div>
                  </dl>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 text-xs">
                    <StatusDot tone={status.tone} label={status.label} />
                    {r.last_reminder_at && <span className="text-muted">Diingatkan {formatDate(r.last_reminder_at)}</span>}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {total > PAGE_SIZE && (
        <nav aria-label="Halaman" className="flex items-center justify-between gap-3 text-sm">
          {page > 1 ? (
            <Link href={href({ hal: page - 1 === 1 ? null : page - 1 })} className={chip(false)}>
              Sebelumnya
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted">
            Halaman {page} dari {Math.ceil(total / PAGE_SIZE)}
          </span>
          {page * PAGE_SIZE < total ? (
            <Link href={href({ hal: page + 1 })} className={chip(false)}>
              Berikutnya
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}

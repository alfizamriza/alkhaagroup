import { CalendarClock, CalendarX2, Package, Plus, Scissors } from "lucide-react";
import type { Metadata } from "next";
import { ActivityCard } from "@/components/ui/activity-card";
import { Card, SectionTitle } from "@/components/ui/card";
import { DataCard } from "@/components/ui/data-card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { PillButton } from "@/components/ui/pill-button";
import { PanelStat, SidePanel } from "@/components/ui/side-panel";
import { StatNumber } from "@/components/ui/stat-number";
import { StatusDot } from "@/components/ui/status-dot";
import { requireRole } from "@/lib/auth/session";
import { formatRupiah, formatRupiahShort } from "@/lib/format";
import { FilterBar } from "@/components/ui/filter-bar";
import {
  bookingsToday,
  businesses,
  contractsEnding,
  lowStock,
  monthSummary,
  monthlyIncome,
  overdueInvoices,
  roomCards,
  rooms,
  today,
} from "./mock-data";
import { MonthlyChart } from "./monthly-chart";

export const metadata: Metadata = { title: "Dashboard · Alkhaa Group" };

export default async function DashboardPage() {
  await requireRole("super_admin");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={
          <span className="inline-flex w-fit rounded-chip bg-accent px-3 py-1 text-xs font-semibold text-accent-ink">
            Data contoh · {monthSummary.monthLabel}
          </span>
        }
        title="Dashboard"
        // Not wired yet (expenses = later stage); aria-disabled keeps it black per desain.md.
        action={
          <PillButton icon={<Plus className="size-4" aria-hidden />} aria-disabled="true" title="Tersedia di tahap berikutnya">
            Catat Pengeluaran
          </PillButton>
        }
        stats={
          <>
            <StatNumber value={formatRupiahShort(monthSummary.income)} label="Pemasukan" tone="ok" />
            <StatNumber value={formatRupiahShort(monthSummary.expense)} label="Pengeluaran" tone="danger" />
            <StatNumber value={formatRupiahShort(monthSummary.profit)} label="Laba" tone="neutral" />
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* Main column */}
        <div className="flex min-w-0 flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-2">
            {businesses.map((b, i) => (
              <Card key={b.key} tone={i === 0 ? "accent" : "light"} className="flex flex-col gap-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold">{b.name}</h2>
                  <span className={i === 0 ? "text-xs text-accent-ink/70" : "text-xs text-muted"}>{b.note}</span>
                </div>
                <div>
                  <p className={i === 0 ? "text-xs text-accent-ink/70" : "text-xs text-muted"}>Laba bulan ini</p>
                  <p className="text-3xl font-semibold tracking-tight tabular-nums">
                    {formatRupiah(b.income - b.expense)}
                  </p>
                </div>
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className={i === 0 ? "text-xs text-accent-ink/70" : "text-xs text-muted"}>Pemasukan</dt>
                    <dd className="font-semibold tabular-nums">{formatRupiah(b.income)}</dd>
                  </div>
                  <div>
                    <dt className={i === 0 ? "text-xs text-accent-ink/70" : "text-xs text-muted"}>Pengeluaran</dt>
                    <dd className="font-semibold tabular-nums">{formatRupiah(b.expense)}</dd>
                  </div>
                </dl>
              </Card>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Card>
              <SectionTitle subtitle="6 bulan terakhir, gabungan">Pemasukan bulanan</SectionTitle>
              <MonthlyChart data={monthlyIncome} />
            </Card>
            <Card className="flex flex-col gap-4">
              <SectionTitle>Kamar kost</SectionTitle>
              <StatNumber value={`${rooms.occupied}/${rooms.total}`} label="Kamar terisi" />
              <div className="flex flex-col gap-2">
                <StatusDot tone="ok" label={`${rooms.occupied} Terisi`} />
                <StatusDot tone="neutral" label={`${rooms.empty} Kosong`} />
                <StatusDot tone="danger" label={`${rooms.repair} Perbaikan`} />
              </div>
            </Card>
          </div>

          <section>
            <SectionTitle
              subtitle={`${bookingsToday.length} booking`}
              action={
                <FilterBar
                  label="Filter booking"
                  options={[
                    { value: "semua", label: "Semua" },
                    { value: "menunggu", label: "Menunggu", tone: "warn" },
                    { value: "dikonfirmasi", label: "Dikonfirmasi", tone: "ok" },
                    { value: "ditolak", label: "Ditolak", tone: "danger" },
                  ]}
                />
              }
            >
              Booking hari ini
            </SectionTitle>
            <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
              {bookingsToday.map((bk, i) => (
                <ActivityCard
                  key={bk.id}
                  highlighted={i === 0}
                  person={{ name: bk.customer, detail: `Tukang cukur: ${bk.barber}` }}
                  icon={<Scissors className="size-6" />}
                  title={bk.service}
                  time={bk.time}
                  status={{ tone: bk.tone, label: bk.label }}
                />
              ))}
            </div>
          </section>

          <section>
            <SectionTitle
              subtitle={`${rooms.total} kamar · contoh 3 kartu`}
              action={
                <FilterBar
                  label="Filter kamar"
                  options={[
                    { value: "semua", label: "Semua" },
                    { value: "terisi", label: "Terisi", tone: "ok" },
                    { value: "kosong", label: "Kosong", tone: "neutral" },
                    { value: "perbaikan", label: "Perbaikan", tone: "danger" },
                  ]}
                />
              }
            >
              Kamar
            </SectionTitle>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {roomCards.map((r) => (
                <DataCard
                  key={r.id}
                  badge={r.number}
                  title={`Kamar ${r.number}`}
                  subtitle={`Tipe ${r.type}`}
                  tags={[r.type, `Per ${r.period}`]}
                  status={{ tone: r.tone, label: r.label }}
                  meta={formatRupiah(r.price)}
                />
              ))}
            </div>
          </section>
        </div>

        {/* Dark summary panel */}
        <SidePanel className="xl:sticky xl:top-4 xl:self-start">
          <div>
            <SectionTitle inverted subtitle="Ringkasan barber">Hari ini</SectionTitle>
            <div className="grid grid-cols-2 gap-3">
              <PanelStat label="Pemasukan barber" value={formatRupiahShort(today.barberIncome)} highlighted />
              <PanelStat label="Transaksi" value={String(today.barberTransactions)} />
            </div>
          </div>

          <div>
            <SectionTitle inverted subtitle={`${overdueInvoices.length} tagihan`}>Tagihan belum lunas</SectionTitle>
            {overdueInvoices.length === 0 ? (
              <EmptyState inverted title="Semua tagihan lunas" />
            ) : (
              <ul className="flex flex-col gap-2">
                {overdueInvoices.map((inv) => (
                  <li key={inv.id} className="flex items-center justify-between gap-3 rounded-[18px] bg-white/5 p-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{inv.tenant}</p>
                      <p className="text-xs text-white/60">
                        {inv.room}
                        {inv.daysLate > 0 ? ` · telat ${inv.daysLate} hari` : " · jatuh tempo hari ini"}
                      </p>
                      <StatusDot tone={inv.tone} label={inv.label} className="mt-1 text-xs text-white/80" />
                    </div>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">{formatRupiah(inv.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <SectionTitle inverted>Stok menipis</SectionTitle>
            {lowStock.length === 0 ? (
              <EmptyState inverted title="Stok aman" />
            ) : (
              <ul className="flex flex-col gap-2">
                {lowStock.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 rounded-[18px] bg-white/5 p-3">
                    <span className="inline-flex size-9 items-center justify-center rounded-full bg-white/10" aria-hidden>
                      <Package className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm">{s.name}</span>
                    <span className="text-sm font-semibold tabular-nums text-warn">
                      {s.qty} {s.unit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <SectionTitle inverted>Kontrak berakhir bulan ini</SectionTitle>
            {contractsEnding.length === 0 ? (
              <EmptyState
                inverted
                icon={<CalendarX2 className="size-5" aria-hidden />}
                title="Tidak ada kontrak berakhir"
                description="Kontrak yang berakhir 30 hari ke depan muncul di sini."
              />
            ) : (
              <ul className="flex flex-col gap-2">
                {contractsEnding.map((c) => (
                  <li key={c.id} className="flex items-center gap-2 text-sm">
                    <CalendarClock className="size-4" aria-hidden />
                    {c.tenant} · {c.date}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </SidePanel>
      </div>
    </div>
  );
}

import { ChartColumn, CreditCard, FileClock, ShoppingCart } from "lucide-react";
import type { Metadata } from "next";
import { Card, SectionTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { PillButton } from "@/components/ui/pill-button";
import { PanelStat, SidePanel } from "@/components/ui/side-panel";
import { StatNumber } from "@/components/ui/stat-number";
import { requireRole } from "@/lib/auth/session";
import { formatDateLong, formatRupiah, formatRupiahShort, todayJakarta } from "@/lib/format";
import { monthLabel, shortMonthLabel } from "@/lib/report-period";
import { loadDayTransactions, recapOf } from "../barber/day-data";
import { DayRecapCard } from "../barber/day-view";
import { loadContractReminders } from "../kost/invoice-data";
import {
  loadBarberToday,
  loadBookingsToday,
  loadCustomerWinback,
  loadLowStock,
  loadMonthlySummary,
  loadRoomCounts,
  loadUnpaid,
  loadWinbackCard,
  moneyOf,
  type MonthMoney,
} from "./data";
import { MonthlyChart } from "./monthly-chart";
import { WinbackCard } from "./winback-card";
import { BookingsTodayCard, ContractsCard, LowStockList, MoreLink, RoomsCard, UnpaidList } from "./parts";

export const metadata: Metadata = { title: "Dashboard · Alkhaa Group" };

function Eyebrow({ text }: { text: string }) {
  return <span className="inline-flex w-fit rounded-chip bg-accent px-3 py-1 text-xs font-semibold text-accent-ink">{text}</span>;
}

export default async function DashboardPage() {
  const profile = await requireRole("super_admin", "kasir_barber", "admin_kost");
  if (profile.role === "kasir_barber") return <KasirDashboard />;
  if (profile.role === "admin_kost") return <KostDashboard />;
  return <OwnerDashboard />;
}

function BusinessCard({ name, money, highlighted, note }: { name: string; money: MonthMoney; highlighted?: boolean; note: string }) {
  const sub = highlighted ? "text-xs text-accent-ink/70" : "text-xs text-muted";
  return (
    <Card tone={highlighted ? "accent" : "light"} className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{name}</h2>
        <span className={sub}>{note}</span>
      </div>
      <div>
        <p className={sub}>Laba bulan ini</p>
        <p className="text-3xl font-semibold tracking-tight tabular-nums">{formatRupiah(money.laba)}</p>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className={sub}>Pemasukan</dt>
          <dd className="font-semibold tabular-nums">{formatRupiah(money.pemasukan)}</dd>
        </div>
        <div>
          <dt className={sub}>Pengeluaran</dt>
          <dd className="font-semibold tabular-nums">{formatRupiah(money.pengeluaran)}</dd>
        </div>
      </dl>
    </Card>
  );
}

async function OwnerDashboard() {
  const [summary, rooms, unpaid, lowStock, bookings, contracts, today, winback, winbackCard] = await Promise.all([
    loadMonthlySummary(6),
    loadRoomCounts(),
    loadUnpaid(5),
    loadLowStock(),
    loadBookingsToday(),
    loadContractReminders(),
    loadBarberToday(),
    loadCustomerWinback(),
    loadWinbackCard(),
  ]);
  const month = summary.months[summary.months.length - 1];
  const barber = moneyOf(summary, "barber", month);
  const kost = moneyOf(summary, "kost", month);
  const all = { pemasukan: barber.pemasukan + kost.pemasukan, pengeluaran: barber.pengeluaran + kost.pengeluaran, laba: barber.laba + kost.laba };
  const chart = summary.months.map((m) => ({
    month: shortMonthLabel(m),
    value: moneyOf(summary, "barber", m).pemasukan + moneyOf(summary, "kost", m).pemasukan,
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={<Eyebrow text={monthLabel(month)} />}
        title="Dashboard"
        action={
          <PillButton href="/laporan" icon={<ChartColumn className="size-4" aria-hidden />}>
            Lihat Laporan
          </PillButton>
        }
        stats={
          <>
            <StatNumber value={formatRupiahShort(all.pemasukan)} label="Pemasukan" tone="ok" />
            <StatNumber value={formatRupiahShort(all.pengeluaran)} label="Pengeluaran" tone="danger" />
            <StatNumber value={formatRupiahShort(all.laba)} label="Laba" tone="neutral" />
            <StatNumber value={`${rooms.terisi}/${rooms.total}`} label="Kamar terisi" />
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <BusinessCard name="Barbershop" money={barber} highlighted note={`${today.count} transaksi hari ini`} />
            <BusinessCard name="Kost" money={kost} note={`${rooms.terisi} dari ${rooms.total} kamar terisi`} />
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Card>
              <SectionTitle subtitle="6 bulan terakhir, barber + kost">Pemasukan bulanan</SectionTitle>
              <MonthlyChart data={chart} />
            </Card>
            <RoomsCard rooms={rooms} href="/kost" />
          </div>

          <WinbackCard data={winbackCard} />
          <BookingsTodayCard bookings={bookings} />
          <ContractsCard contracts={contracts} />
        </div>

        <SidePanel className="xl:sticky xl:top-4 xl:self-start">
          <div>
            <SectionTitle inverted subtitle="Ringkasan barber">Hari ini</SectionTitle>
            <div className="grid grid-cols-2 gap-3">
              <PanelStat label="Pemasukan barber" value={formatRupiahShort(today.income)} highlighted />
              <PanelStat label="Transaksi" value={String(today.count)} />
            </div>
          </div>
          <div>
            <SectionTitle inverted action={<MoreLink href="/barber/pelanggan?segmen=belum_balik" inverted>Pelanggan</MoreLink>}>
              Pelanggan barber
            </SectionTitle>
            <div className="rounded-[18px] border border-white/10 bg-white/5 p-4">
              <p className="text-3xl font-light leading-none tracking-tight tabular-nums text-accent">{winback.belumBalik}</p>
              <p className="mt-2 text-sm text-white/70">
                pelanggan belum balik &gt; {winback.days} hari, dari {winback.total} pelanggan tersimpan
              </p>
            </div>
          </div>
          <div>
            <SectionTitle inverted action={<MoreLink href="/kost/tagihan" inverted>Tagihan</MoreLink>}>
              Tagihan belum lunas
            </SectionTitle>
            <UnpaidList unpaid={unpaid} inverted />
          </div>
          <div>
            <SectionTitle inverted subtitle={`${lowStock.length} item`}>
              Stok menipis
            </SectionTitle>
            <LowStockList items={lowStock} />
          </div>
        </SidePanel>
      </div>
    </div>
  );
}

async function KasirDashboard() {
  const today = todayJakarta();
  const [rows, bookings, winbackCard] = await Promise.all([loadDayTransactions(today, false), loadBookingsToday(), loadWinbackCard()]);
  // Today's rows only (RLS limits the kasir to today); no commission is selected.
  const recap = recapOf(rows, false);
  const methods = new Map<string, { count: number; total: number }>();
  for (const t of rows) {
    const m = methods.get(t.paymentName) ?? { count: 0, total: 0 };
    m.count += 1;
    m.total += t.total;
    methods.set(t.paymentName, m);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={<Eyebrow text={formatDateLong(new Date())} />}
        title="Dashboard"
        action={
          <PillButton href="/barber/kasir" icon={<ShoppingCart className="size-4" aria-hidden />}>
            Buka Kasir
          </PillButton>
        }
        stats={
          <>
            <StatNumber value={formatRupiahShort(recap.total)} label="Pemasukan hari ini" tone="ok" />
            <StatNumber value={String(recap.count)} label="Transaksi" />
            <StatNumber value={String(bookings.length)} label="Booking hari ini" tone="warn" />
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <DayRecapCard recap={recap} title="Rekap hari ini" />
        <Card>
          <SectionTitle subtitle="Hari ini">Per metode bayar</SectionTitle>
          {methods.size === 0 ? (
            <EmptyState icon={<CreditCard className="size-5" aria-hidden />} title="Belum ada transaksi hari ini" />
          ) : (
            <ul className="flex flex-col gap-2" aria-label="Rekap per metode bayar">
              {[...methods].map(([name, m]) => (
                <li key={name} className="flex items-center gap-3 rounded-[18px] bg-bg px-4 py-3 text-sm">
                  <span className="min-w-0 flex-1 font-semibold">{name}</span>
                  <span className="text-muted">{m.count} trx</span>
                  <span className="font-semibold tabular-nums">{formatRupiah(m.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <WinbackCard data={winbackCard} />
      <BookingsTodayCard bookings={bookings} />
    </div>
  );
}

async function KostDashboard() {
  const [summary, rooms, unpaid, contracts] = await Promise.all([loadMonthlySummary(1), loadRoomCounts(), loadUnpaid(8), loadContractReminders()]);
  const month = summary.months[0];
  const kost = moneyOf(summary, "kost", month);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={<Eyebrow text={monthLabel(month)} />}
        title="Dashboard"
        action={
          <PillButton href="/kost/tagihan" icon={<FileClock className="size-4" aria-hidden />}>
            Buka Tagihan
          </PillButton>
        }
        stats={
          <>
            <StatNumber value={`${rooms.terisi}/${rooms.total}`} label="Kamar terisi" tone="ok" />
            <StatNumber value={String(unpaid.count)} label="Belum lunas" tone="neutral" />
            <StatNumber value={String(unpaid.overdue)} label="Telat" tone="warn" />
          </>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <BusinessCard name="Kost" money={kost} highlighted note={monthLabel(month)} />
        <RoomsCard rooms={rooms} href="/kost" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <SectionTitle action={<MoreLink href="/kost/tagihan">Semua tagihan</MoreLink>}>Tagihan belum lunas</SectionTitle>
          <UnpaidList unpaid={unpaid} />
        </Card>
        <ContractsCard contracts={contracts} />
      </div>
    </div>
  );
}

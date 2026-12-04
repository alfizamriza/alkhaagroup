import { Download, FileSpreadsheet, FileText } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Card, SectionTitle } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { StatNumber } from "@/components/ui/stat-number";
import { requireRole } from "@/lib/auth/session";
import { cx } from "@/lib/cx";
import { formatDateTime, formatRupiah, formatRupiahShort, todayJakarta } from "@/lib/format";
import { correctionTitle } from "@/lib/correction";
import { loadReport } from "@/lib/report-data";
import { SALARY_NOTE, commissionText, occupancyFormula, salaryFormula } from "@/lib/report-export/common";
import { BUSINESS_LABEL, dateLabel, parsePeriod, periodQuery } from "@/lib/report-period";
import { PeriodPicker } from "./period-picker";
import { TrendChart } from "./trend-chart";

export const metadata: Metadata = { title: "Laporan · Alkhaa Group" };

const pill =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-chip px-5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

type Col = { label: string; num?: boolean };

/** Light table: scrolls sideways on small screens. Numbers right-aligned. */
function ReportTable({ label, cols, rows, foot, empty }: { label: string; cols: Col[]; rows: ReactNode[][]; foot?: ReactNode[]; empty: string }) {
  if (rows.length === 0) return <p className="rounded-[18px] bg-bg px-4 py-6 text-center text-sm text-muted">{empty}</p>;
  const cell = (i: number) => cx("px-3 py-2.5", cols[i]?.num && "text-right tabular-nums");
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-max border-separate border-spacing-0 text-sm" aria-label={label}>
        <thead>
          <tr className="text-left text-xs text-muted">
            {cols.map((c, i) => (
              <th key={c.label} scope="col" className={cx(cell(i), "font-medium")}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri} className="odd:bg-bg">
              {r.map((v, i) => (
                <td key={i} className={cx(cell(i), i === 0 && "rounded-l-[14px] font-semibold", i === r.length - 1 && "rounded-r-[14px]")}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {foot && (
          <tfoot>
            <tr className="font-semibold">
              {foot.map((v, i) => (
                <td key={i} className={cx(cell(i), "border-t border-line")}>
                  {v}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

export default async function ReportPage({ searchParams }: PageProps<"/laporan">) {
  await requireRole("super_admin");
  const today = todayJakarta();
  const period = parsePeriod(await searchParams, today);
  const data = await loadReport(period);
  const q = periodQuery(period);
  const wantBarber = period.usaha !== "kost";
  const wantKost = period.usaha !== "barber";
  const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((s, r) => s + f(r), 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={
          <span className="inline-flex w-fit rounded-chip bg-accent px-3 py-1 text-xs font-semibold text-accent-ink">
            {period.label}
            {period.preset !== "rentang" ? ` · ${dateLabel(period.from)} s.d. ${dateLabel(period.to)}` : ""}
          </span>
        }
        title="Laporan"
        action={
          <div className="flex flex-wrap gap-2">
            <a href={`/api/laporan/excel?${q}`} download className={cx(pill, "bg-surface-dark text-white hover:bg-black")}>
              <FileSpreadsheet className="size-4" aria-hidden /> Export Excel
            </a>
            <a href={`/api/laporan/pdf?${q}`} download className={cx(pill, "bg-surface text-ink hover:bg-white/70")}>
              <FileText className="size-4" aria-hidden /> Export PDF
            </a>
          </div>
        }
        stats={
          <>
            <StatNumber value={formatRupiahShort(data.totals.all.pemasukan)} label="Pemasukan" tone="ok" />
            <StatNumber value={formatRupiahShort(data.totals.all.pengeluaran)} label="Pengeluaran" tone="danger" />
            <StatNumber value={formatRupiahShort(data.totals.all.laba)} label="Laba" tone="neutral" />
          </>
        }
      />

      <PeriodPicker period={period} thisMonth={today.slice(0, 7)} />
      {period.error && <FormMessage tone="error">{period.error}</FormMessage>}

      <Card>
        <SectionTitle subtitle={`Pemasukan, pengeluaran, dan laba · ${period.label}`}>Ringkasan laba rugi</SectionTitle>
        <ReportTable
          label="Ringkasan laba rugi"
          cols={[{ label: "Usaha" }, { label: "Pemasukan", num: true }, { label: "Pengeluaran", num: true }, { label: "Laba", num: true }]}
          rows={(["barber", "kost"] as const)
            .filter((b) => (b === "barber" ? wantBarber : wantKost))
            .map((b) => [BUSINESS_LABEL[b], formatRupiah(data.totals[b].pemasukan), formatRupiah(data.totals[b].pengeluaran), formatRupiah(data.totals[b].laba)])}
          foot={["Total", formatRupiah(data.totals.all.pemasukan), formatRupiah(data.totals.all.pengeluaran), formatRupiah(data.totals.all.laba)]}
          empty=""
        />
      </Card>

      <Card>
        <SectionTitle subtitle={data.grain === "day" ? "Pemasukan per hari" : "Pemasukan per bulan"}>Grafik pemasukan</SectionTitle>
        <TrendChart points={data.trend} grain={data.grain} />
      </Card>

      {wantBarber && (
        <>
          <Card>
            <SectionTitle subtitle="Transaksi, pendapatan, komisi, gaji tetap">Gaji tukang cukur</SectionTitle>
            <ReportTable
              label="Gaji tukang cukur"
              cols={[
                { label: "Tukang cukur" },
                { label: "Bagi hasil" },
                { label: "Trx", num: true },
                { label: "Pendapatan", num: true },
                { label: "Komisi", num: true },
                { label: "Gaji tetap", num: true },
                { label: "Total", num: true },
                { label: "Slip" },
              ]}
              rows={data.barbers.map((b) => [
                b.isActive ? b.name : `${b.name} (nonaktif)`,
                <span key="c" className="font-normal text-muted">
                  {commissionText(b)}
                </span>,
                b.transactions,
                formatRupiah(b.revenue),
                formatRupiah(b.commission),
                formatRupiah(b.salary),
                formatRupiah(b.total),
                <a
                  key="s"
                  href={`/api/laporan/slip?${periodQuery(period, { barber: b.barberId })}`}
                  download
                  aria-label={`Unduh slip gaji ${b.name}`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-chip bg-surface px-3 text-xs font-semibold hover:bg-line"
                >
                  <Download className="size-4" aria-hidden /> PDF
                </a>,
              ])}
              foot={[
                "Total",
                "",
                sum(data.barbers, (b) => b.transactions),
                formatRupiah(sum(data.barbers, (b) => b.revenue)),
                formatRupiah(sum(data.barbers, (b) => b.commission)),
                formatRupiah(sum(data.barbers, (b) => b.salary)),
                formatRupiah(sum(data.barbers, (b) => b.total)),
                "",
              ]}
              empty="Belum ada tukang cukur aktif."
            />
            <div className="mt-3 flex flex-col gap-1 text-xs text-muted">
              {data.barbers
                .filter((b) => b.commissionType === "gaji_tetap")
                .map((b) => (
                  <p key={b.barberId}>
                    <span className="font-semibold text-ink">{b.name}:</span> {salaryFormula(b, data)}
                  </p>
                ))}
              <p>{SALARY_NOTE}</p>
            </div>
          </Card>

          <Card>
            <SectionTitle subtitle="Qty dan pendapatan">Per layanan</SectionTitle>
            <ReportTable
              label="Pendapatan per layanan"
              cols={[{ label: "Layanan" }, { label: "Kategori" }, { label: "Qty", num: true }, { label: "Pendapatan", num: true }]}
              rows={data.services.map((s) => [s.name, s.category, s.qty, formatRupiah(s.revenue)])}
              foot={["Total", "", sum(data.services, (s) => s.qty), formatRupiah(sum(data.services, (s) => s.revenue))]}
              empty="Belum ada transaksi pada periode ini."
            />
          </Card>
        </>
      )}

      <Card>
        <SectionTitle subtitle="Transaksi barber dan pembayaran sewa">Per metode bayar</SectionTitle>
        <ReportTable
          label="Pemasukan per metode bayar"
          cols={[{ label: "Usaha" }, { label: "Metode" }, { label: "Jumlah", num: true }, { label: "Nominal", num: true }]}
          rows={data.methods.map((m) => [BUSINESS_LABEL[m.business], m.name, m.count, formatRupiah(m.amount)])}
          foot={["Total", "", sum(data.methods, (m) => m.count), formatRupiah(sum(data.methods, (m) => m.amount))]}
          empty="Belum ada pemasukan pada periode ini."
        />
      </Card>

      {wantKost && (
        <>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <Card className="flex flex-col gap-3">
              <SectionTitle subtitle="Hari-kamar terisi dibanding tersedia">Tingkat hunian</SectionTitle>
              {data.occupancy && data.occupancy.days > 0 ? (
                <>
                  <StatNumber value={`${data.occupancy.rate.toLocaleString("id-ID")}%`} label={`${data.occupancy.rooms} kamar aktif`} tone="ok" />
                  <p className="text-xs text-muted">{occupancyFormula(data.occupancy)}. Hari setelah hari ini tidak dihitung.</p>
                </>
              ) : (
                <p className="text-sm text-muted">Periode belum dimulai.</p>
              )}
            </Card>
            <Card>
              <SectionTitle subtitle="Pembayaran sewa yang diterima">Per kamar</SectionTitle>
              <ReportTable
                label="Pembayaran sewa per kamar"
                cols={[{ label: "Kamar" }, { label: "Pembayaran", num: true }, { label: "Nominal", num: true }]}
                rows={data.rooms.map((r) => [r.roomNumber, r.count, formatRupiah(r.amount)])}
                foot={["Total", sum(data.rooms, (r) => r.count), formatRupiah(sum(data.rooms, (r) => r.amount))]}
                empty="Belum ada kamar."
              />
            </Card>
          </div>

          <Card>
            <SectionTitle subtitle="Jatuh tempo s.d. akhir periode, sisa per hari ini">Tagihan belum lunas</SectionTitle>
            <ReportTable
              label="Tagihan belum lunas"
              cols={[{ label: "Kamar" }, { label: "Penghuni" }, { label: "Jatuh tempo" }, { label: "Nominal", num: true }, { label: "Sisa", num: true }]}
              rows={data.unpaid.map((u) => [
                u.roomNumber,
                u.tenantName,
                <span key="d" className={u.overdue ? "font-semibold text-warn" : ""}>
                  {dateLabel(u.dueDate)}
                  {u.overdue ? " · Telat" : ""}
                </span>,
                formatRupiah(u.amount),
                formatRupiah(u.remaining),
              ])}
              foot={["Total", "", "", formatRupiah(sum(data.unpaid, (u) => u.amount)), formatRupiah(sum(data.unpaid, (u) => u.remaining))]}
              empty="Tidak ada tagihan belum lunas."
            />
          </Card>
        </>
      )}

      <Card>
        <SectionTitle subtitle="Per usaha dan kategori">Pengeluaran</SectionTitle>
        <ReportTable
          label="Pengeluaran per kategori"
          cols={[{ label: "Usaha" }, { label: "Kategori" }, { label: "Jumlah", num: true }, { label: "Nominal", num: true }]}
          rows={data.expenseCategories.map((c) => [BUSINESS_LABEL[c.business], c.name, c.count, formatRupiah(c.amount)])}
          foot={["Total", "", sum(data.expenseCategories, (c) => c.count), formatRupiah(sum(data.expenseCategories, (c) => c.amount))]}
          empty="Belum ada pengeluaran pada periode ini."
        />
      </Card>

      <Card>
        <SectionTitle subtitle="Perubahan oleh Super Admin pada data bertanggal dalam periode ini; angka di atas sudah memakai hasil koreksi">
          Koreksi pada periode ini
        </SectionTitle>
        <ReportTable
          label="Koreksi pada periode ini"
          cols={[
            { label: "Koreksi" },
            { label: "Usaha" },
            { label: "Selisih", num: true },
            { label: "Selisih komisi", num: true },
            { label: "Oleh" },
            { label: "Waktu" },
            { label: "Alasan" },
          ]}
          rows={data.corrections.map((c) => [
            correctionTitle(c),
            BUSINESS_LABEL[c.business],
            c.amountDelta === null ? "-" : formatRupiah(c.amountDelta),
            c.commissionDelta === null ? "-" : formatRupiah(c.commissionDelta),
            c.by,
            `${formatDateTime(c.createdAt)} WIB`,
            <span key="r" className="block max-w-80 whitespace-normal">
              {c.reason}
            </span>,
          ])}
          empty="Tidak ada koreksi pada periode ini."
        />
      </Card>
    </div>
  );
}

import "server-only";
import writeXlsxFile from "write-excel-file/node";
import { correctionTitle } from "@/lib/correction";
import { formatDateTime } from "@/lib/format";
import type { ReportData } from "@/lib/report-data";
import { BUSINESS_LABEL } from "@/lib/report-period";
import { ORG_NAME, SALARY_NOTE, commissionText, generatedLabel, occupancyFormula, periodText, salaryFormula, usahaLabel } from "./common";

// Numbers are written as real numbers (type Number) with a Rupiah display format, never as text.
type Cell = { value: string | number | Date | null; type?: StringConstructor | NumberConstructor | DateConstructor; format?: string; fontWeight?: "bold"; columnSpan?: number } | null;
type Row = Cell[];

const RP = '"Rp "#,##0';
const txt = (value: string | null, bold = false): Cell => ({ value: value ?? "", type: String, ...(bold ? { fontWeight: "bold" as const } : {}) });
const num = (value: number): Cell => ({ value, type: Number, format: "#,##0" });
const rp = (value: number, bold = false): Cell => ({ value, type: Number, format: RP, ...(bold ? { fontWeight: "bold" as const } : {}) });
const pct = (value: number): Cell => ({ value: value / 100, type: Number, format: "0.0%" });
const date = (iso: string): Cell => ({ value: new Date(`${iso}T00:00:00Z`), type: Date, format: "dd/mm/yyyy" });
const head = (...labels: string[]): Row => labels.map((l) => txt(l, true));

function sheet(name: string, title: string, data: ReportData, generated: string, body: Row[], widths: number[]) {
  const top: Row[] = [
    [txt(ORG_NAME, true)],
    [txt(title, true)],
    [txt(`Periode: ${periodText(data.period)}`)],
    [txt(`Usaha: ${usahaLabel(data.period)}`)],
    [txt(`Dibuat: ${generated}`)],
    [],
  ];
  const rows = [...top, ...body];
  const cols = Math.max(...rows.map((r) => r.length), 1);
  // Every row the same length (empty cells as null).
  return {
    sheet: name,
    data: rows.map((r) => [...r, ...Array(cols - r.length).fill(null)]),
    columns: widths.map((width) => ({ width })),
  };
}

export async function buildExcel(data: ReportData): Promise<Buffer> {
  const generated = generatedLabel();
  const p = data.period;
  const wantBarber = p.usaha !== "kost";
  const wantKost = p.usaha !== "barber";
  const sheets = [];

  const summary: Row[] = [head("Usaha", "Pemasukan", "Pengeluaran", "Laba")];
  for (const b of ["barber", "kost"] as const) {
    if ((b === "barber" && !wantBarber) || (b === "kost" && !wantKost)) continue;
    summary.push([txt(BUSINESS_LABEL[b]), rp(data.totals[b].pemasukan), rp(data.totals[b].pengeluaran), rp(data.totals[b].laba)]);
  }
  summary.push([txt("Total", true), rp(data.totals.all.pemasukan, true), rp(data.totals.all.pengeluaran, true), rp(data.totals.all.laba, true)]);
  if (data.occupancy) {
    summary.push([], [txt("Tingkat hunian", true), pct(data.occupancy.rate)], [txt(occupancyFormula(data.occupancy))]);
  }
  sheets.push(sheet("Ringkasan", "Ringkasan laba rugi", data, generated, summary, [22, 18, 18, 18]));

  sheets.push(
    sheet(
      "Tren",
      data.grain === "day" ? "Pemasukan dan pengeluaran per hari" : "Pemasukan dan pengeluaran per bulan",
      data,
      generated,
      [
        head(data.grain === "day" ? "Tanggal" : "Bulan", "Pemasukan", "Pengeluaran", "Laba"),
        ...data.trend.map((t) => [date(t.period), rp(t.pemasukan), rp(t.pengeluaran), rp(t.pemasukan - t.pengeluaran)]),
      ],
      [14, 18, 18, 18],
    ),
  );

  if (wantBarber) {
    const totals = data.barbers.reduce(
      (s, b) => ({ trx: s.trx + b.transactions, rev: s.rev + b.revenue, kom: s.kom + b.commission, gaji: s.gaji + b.salary, total: s.total + b.total }),
      { trx: 0, rev: 0, kom: 0, gaji: 0, total: 0 },
    );
    sheets.push(
      sheet(
        "Gaji Tukang Cukur",
        "Laporan gaji tukang cukur",
        data,
        generated,
        [
          head("Tukang cukur", "Bagi hasil", "Transaksi", "Pendapatan", "Komisi", "Gaji tetap", "Total", "Rumus gaji tetap"),
          ...data.barbers.map((b) => [
            txt(b.isActive ? b.name : `${b.name} (nonaktif)`),
            txt(commissionText(b)),
            num(b.transactions),
            rp(b.revenue),
            rp(b.commission),
            rp(b.salary),
            rp(b.total),
            txt(salaryFormula(b, data)),
          ]),
          [txt("Total", true), txt(""), num(totals.trx), rp(totals.rev, true), rp(totals.kom, true), rp(totals.gaji, true), rp(totals.total, true), txt("")],
          [],
          [txt(SALARY_NOTE)],
        ],
        [24, 30, 11, 16, 16, 16, 16, 60],
      ),
      sheet(
        "Layanan",
        "Pendapatan per layanan",
        data,
        generated,
        [head("Layanan", "Kategori", "Qty", "Pendapatan"), ...data.services.map((s) => [txt(s.name), txt(s.category), num(s.qty), rp(s.revenue)])],
        [28, 22, 8, 18],
      ),
    );
  }

  sheets.push(
    sheet(
      "Metode Bayar",
      "Pemasukan per metode bayar",
      data,
      generated,
      [head("Usaha", "Metode", "Jumlah", "Nominal"), ...data.methods.map((m) => [txt(BUSINESS_LABEL[m.business]), txt(m.name), num(m.count), rp(m.amount)])],
      [12, 20, 10, 18],
    ),
  );

  if (wantKost) {
    sheets.push(
      sheet(
        "Kost per Kamar",
        "Pembayaran sewa per kamar",
        data,
        generated,
        [head("Kamar", "Jumlah pembayaran", "Nominal"), ...data.rooms.map((r) => [txt(r.roomNumber), num(r.count), rp(r.amount)])],
        [12, 18, 18],
      ),
      sheet(
        "Tagihan Belum Lunas",
        "Tagihan belum lunas (jatuh tempo s.d. akhir periode, sisa per hari ini)",
        data,
        generated,
        [
          head("Kamar", "Penghuni", "Periode mulai", "Jatuh tempo", "Nominal", "Sisa", "Telat"),
          ...data.unpaid.map((u) => [txt(u.roomNumber), txt(u.tenantName), date(u.periodStart), date(u.dueDate), rp(u.amount), rp(u.remaining), txt(u.overdue ? "Ya" : "Tidak")]),
          [txt("Total", true), txt(""), txt(""), txt(""), rp(data.unpaid.reduce((s, u) => s + u.amount, 0), true), rp(data.unpaid.reduce((s, u) => s + u.remaining, 0), true), txt("")],
        ],
        [10, 24, 14, 14, 16, 16, 8],
      ),
    );
  }

  sheets.push(
    sheet(
      "Pengeluaran",
      "Pengeluaran per kategori",
      data,
      generated,
      [head("Usaha", "Kategori", "Jumlah", "Nominal"), ...data.expenseCategories.map((c) => [txt(BUSINESS_LABEL[c.business]), txt(c.name), num(c.count), rp(c.amount)])],
      [12, 26, 10, 18],
    ),
  );

  sheets.push(
    sheet(
      "Koreksi",
      "Koreksi pada periode ini (angka di sheet lain sudah memakai hasil koreksi)",
      data,
      generated,
      [
        head("Koreksi", "Usaha", "Selisih", "Selisih komisi", "Oleh", "Waktu", "Alasan"),
        ...data.corrections.map((c) => [
          txt(correctionTitle(c)),
          txt(BUSINESS_LABEL[c.business]),
          c.amountDelta === null ? txt("-") : rp(c.amountDelta),
          c.commissionDelta === null ? txt("-") : rp(c.commissionDelta),
          txt(c.by),
          txt(`${formatDateTime(c.createdAt)} WIB`),
          txt(c.reason),
        ]),
      ],
      [40, 10, 16, 16, 18, 20, 50],
    ),
  );

  return writeXlsxFile(sheets as never, { fontFamily: "Calibri", fontSize: 11 }).toBuffer();
}

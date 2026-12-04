import "server-only";
import { jsPDF } from "jspdf";
import { autoTable, type RowInput, type UserOptions } from "jspdf-autotable";
import { formatRupiah } from "@/lib/format";
import { correctionTitle } from "@/lib/correction";
import type { BarberReportRow, CorrectionRow, ReportData } from "@/lib/report-data";
import { BUSINESS_LABEL, dateLabel } from "@/lib/report-period";
import { ORG_NAME, SALARY_NOTE, commissionText, generatedLabel, occupancyFormula, periodText, salaryFormula, usahaLabel } from "./common";

// Plain jsPDF with the built-in Helvetica font: no browser, no font files, runs on Vercel serverless.
// Text uses ASCII punctuation ("s.d.", "x") so the standard font encodes every character.

const M = 14; // page margin, mm
const INK: [number, number, number] = [15, 15, 15];
const MUTED: [number, number, number] = [138, 138, 138];
const DARK: [number, number, number] = [17, 17, 17];
const LIME: [number, number, number] = [200, 240, 60];
const ROW_ALT: [number, number, number] = [246, 246, 246];

type Doc = jsPDF & { lastAutoTable?: { finalY: number } };

/** Free text typed by users (reasons): keep what the built-in font can encode (Latin-1). */
const latin1 = (s: string) =>
  s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/[^\x20-\xff]/g, "?");

/** Corrections table (report and slip). Returns the y below it. */
function correctionsTable(doc: Doc, y: number, rows: CorrectionRow[], withCommission: boolean) {
  const right = { halign: "right" as const };
  return table(doc, y, {
    head: [withCommission ? ["Koreksi", "Selisih", "Selisih komisi", "Oleh", "Alasan"] : ["Koreksi", "Selisih", "Oleh", "Alasan"]],
    body: rows.map((c) => {
      const r = [correctionTitle(c), c.amountDelta === null ? "-" : rp(c.amountDelta)];
      if (withCommission) r.push(c.commissionDelta === null ? "-" : rp(c.commissionDelta));
      r.push(latin1(c.by), latin1(c.reason));
      return r;
    }),
    columnStyles: withCommission ? { 1: right, 2: right } : { 1: right },
  });
}

function newDoc(): Doc {
  return new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" }) as Doc;
}

/** Header block: org name, title, period, generated time. Returns the y below it. */
function header(doc: Doc, title: string, lines: string[]) {
  doc.setFillColor(...LIME);
  doc.rect(M, M, 4, 12, "F");
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold").setFontSize(18).text(ORG_NAME, M + 7, M + 5);
  doc.setFont("helvetica", "normal").setFontSize(11).text(title, M + 7, M + 11);
  doc.setFontSize(9).setTextColor(...MUTED);
  let y = M + 19;
  for (const l of lines) {
    doc.text(l, M, y);
    y += 4.5;
  }
  doc.setTextColor(...INK);
  return y + 3;
}

function ensureSpace(doc: Doc, y: number, need = 30) {
  if (y + need > doc.internal.pageSize.getHeight() - M) {
    doc.addPage();
    return M + 4;
  }
  return y;
}

function sectionTitle(doc: Doc, y: number, text: string) {
  y = ensureSpace(doc, y);
  doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(...INK).text(text, M, y);
  return y + 2;
}

function table(doc: Doc, y: number, opts: Omit<UserOptions, "startY">) {
  // columnStyles only reach body cells; align header and total cells of number columns too.
  const rightCols = new Set(
    Object.entries(opts.columnStyles ?? {})
      .filter(([, st]) => (st as { halign?: string }).halign === "right")
      .map(([k]) => Number(k)),
  );
  autoTable(doc, {
    didParseCell: (h) => {
      if (h.section !== "body" && rightCols.has(h.column.index)) h.cell.styles.halign = "right";
    },
    startY: y,
    margin: { left: M, right: M },
    theme: "plain",
    styles: { font: "helvetica", fontSize: 8.5, cellPadding: 1.8, textColor: INK },
    headStyles: { fillColor: DARK, textColor: [255, 255, 255], fontStyle: "bold" },
    alternateRowStyles: { fillColor: ROW_ALT },
    footStyles: { fontStyle: "bold", fillColor: [236, 236, 236] },
    ...opts,
  });
  return (doc.lastAutoTable?.finalY ?? y) + 7;
}

function note(doc: Doc, y: number, text: string) {
  y = ensureSpace(doc, y, 12);
  doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...MUTED);
  const lines = doc.splitTextToSize(text, doc.internal.pageSize.getWidth() - 2 * M);
  doc.text(lines, M, y);
  doc.setTextColor(...INK);
  return y + lines.length * 3.6 + 4;
}

function footer(doc: Doc, label: string) {
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(...MUTED);
    const h = doc.internal.pageSize.getHeight();
    doc.text(`${ORG_NAME} - ${label}`, M, h - 7);
    doc.text(`Halaman ${i} dari ${pages}`, doc.internal.pageSize.getWidth() - M, h - 7, { align: "right" });
  }
}

const right = { halign: "right" as const };
const rp = (v: number) => formatRupiah(v);

export function buildReportPdf(data: ReportData): Buffer {
  const doc = newDoc();
  const p = data.period;
  const wantBarber = p.usaha !== "kost";
  const wantKost = p.usaha !== "barber";
  let y = header(doc, "Laporan Keuangan", [
    `Periode: ${periodText(p)}`,
    `Usaha: ${usahaLabel(p)}`,
    `Dibuat: ${generatedLabel()}`,
  ]);

  // Summary
  y = sectionTitle(doc, y, "Ringkasan laba rugi");
  const sumRows: RowInput[] = (["barber", "kost"] as const)
    .filter((b) => (b === "barber" ? wantBarber : wantKost))
    .map((b) => [BUSINESS_LABEL[b], rp(data.totals[b].pemasukan), rp(data.totals[b].pengeluaran), rp(data.totals[b].laba)]);
  y = table(doc, y, {
    head: [["Usaha", "Pemasukan", "Pengeluaran", "Laba"]],
    body: sumRows,
    foot: [["Total", rp(data.totals.all.pemasukan), rp(data.totals.all.pengeluaran), rp(data.totals.all.laba)]],
    columnStyles: { 1: right, 2: right, 3: right },
  });
  if (data.occupancy) y = note(doc, y - 3, `Tingkat hunian: ${occupancyFormula(data.occupancy)}`);

  // Trend
  y = sectionTitle(doc, y, data.grain === "day" ? "Per hari" : "Per bulan");
  y = table(doc, y, {
    head: [[data.grain === "day" ? "Tanggal" : "Bulan", "Pemasukan", "Pengeluaran", "Laba"]],
    body: data.trend.map((t) => [
      data.grain === "day" ? dateLabel(t.period) : t.period.slice(0, 7),
      rp(t.pemasukan),
      rp(t.pengeluaran),
      rp(t.pemasukan - t.pengeluaran),
    ]),
    columnStyles: { 1: right, 2: right, 3: right },
  });

  if (wantBarber) {
    y = sectionTitle(doc, y, "Gaji tukang cukur");
    const tot = data.barbers.reduce((s, b) => [s[0] + b.transactions, s[1] + b.revenue, s[2] + b.commission, s[3] + b.salary, s[4] + b.total], [0, 0, 0, 0, 0]);
    y = table(doc, y, {
      head: [["Tukang cukur", "Bagi hasil", "Trx", "Pendapatan", "Komisi", "Gaji tetap", "Total"]],
      body: data.barbers.map((b) => [
        b.isActive ? b.name : `${b.name} (nonaktif)`,
        commissionText(b),
        String(b.transactions),
        rp(b.revenue),
        rp(b.commission),
        rp(b.salary),
        rp(b.total),
      ]),
      foot: [["Total", "", String(tot[0]), rp(tot[1]), rp(tot[2]), rp(tot[3]), rp(tot[4])]],
      columnStyles: { 2: right, 3: right, 4: right, 5: right, 6: right },
    });
    const formulas = data.barbers.filter((b) => b.commissionType === "gaji_tetap").map((b) => `${b.name}: ${salaryFormula(b, data)}`);
    y = note(doc, y - 3, [...formulas, SALARY_NOTE].join("\n"));

    y = sectionTitle(doc, y, "Pendapatan per layanan");
    y = table(doc, y, {
      head: [["Layanan", "Kategori", "Qty", "Pendapatan"]],
      body: data.services.length ? data.services.map((s) => [s.name, s.category, String(s.qty), rp(s.revenue)]) : [["Belum ada transaksi", "", "", ""]],
      columnStyles: { 2: right, 3: right },
    });
  }

  y = sectionTitle(doc, y, "Pemasukan per metode bayar");
  y = table(doc, y, {
    head: [["Usaha", "Metode", "Jumlah", "Nominal"]],
    body: data.methods.length ? data.methods.map((m) => [BUSINESS_LABEL[m.business], m.name, String(m.count), rp(m.amount)]) : [["Belum ada pemasukan", "", "", ""]],
    columnStyles: { 2: right, 3: right },
  });

  if (wantKost) {
    y = sectionTitle(doc, y, "Pembayaran sewa per kamar");
    y = table(doc, y, {
      head: [["Kamar", "Jumlah pembayaran", "Nominal"]],
      body: data.rooms.map((r) => [r.roomNumber, String(r.count), rp(r.amount)]),
      columnStyles: { 1: right, 2: right },
    });
    y = sectionTitle(doc, y, "Tagihan belum lunas (jatuh tempo s.d. akhir periode, sisa per hari ini)");
    y = table(doc, y, {
      head: [["Kamar", "Penghuni", "Jatuh tempo", "Nominal", "Sisa", "Telat"]],
      body: data.unpaid.length
        ? data.unpaid.map((u) => [u.roomNumber, u.tenantName, dateLabel(u.dueDate), rp(u.amount), rp(u.remaining), u.overdue ? "Ya" : "-"])
        : [["Tidak ada tagihan belum lunas", "", "", "", "", ""]],
      foot: [["Total", "", "", rp(data.unpaid.reduce((s, u) => s + u.amount, 0)), rp(data.unpaid.reduce((s, u) => s + u.remaining, 0)), ""]],
      columnStyles: { 3: right, 4: right },
    });
  }

  y = sectionTitle(doc, y, "Pengeluaran per kategori");
  y = table(doc, y, {
    head: [["Usaha", "Kategori", "Jumlah", "Nominal"]],
    body: data.expenseCategories.length
      ? data.expenseCategories.map((c) => [BUSINESS_LABEL[c.business], c.name, String(c.count), rp(c.amount)])
      : [["Belum ada pengeluaran", "", "", ""]],
    columnStyles: { 2: right, 3: right },
  });

  if (data.corrections.length) {
    y = sectionTitle(doc, y, "Koreksi pada periode ini");
    y = correctionsTable(doc, y, data.corrections, false);
    note(doc, y - 3, "Angka di laporan ini sudah memakai hasil koreksi. Laporan yang dicetak sebelum koreksi tidak ikut berubah.");
  }

  footer(doc, `Laporan ${p.label}`);
  return Buffer.from(doc.output("arraybuffer"));
}

type DailyRow = { date: string; count: number; revenue: number; commission: number };

export function buildSlipPdf(data: ReportData, b: BarberReportRow, daily: DailyRow[], corrections: CorrectionRow[] = []): Buffer {
  const doc = newDoc();
  const p = data.period;
  let y = header(doc, "Slip Gaji Tukang Cukur", [
    `Periode: ${periodText(p)}`,
    `Dibuat: ${generatedLabel()}`,
  ]);

  doc.setFont("helvetica", "bold").setFontSize(14).text(b.name, M, y + 2);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...MUTED).text(`Bagi hasil: ${commissionText(b)}`, M, y + 7);
  doc.setTextColor(...INK);
  y += 14;

  y = table(doc, y, {
    head: [["Rincian", "Nilai"]],
    body: [
      ["Jumlah transaksi", String(b.transactions)],
      ["Pendapatan layanan", rp(b.revenue)],
      ["Komisi", rp(b.commission)],
      ["Gaji tetap", rp(b.salary)],
    ],
    foot: [["Total diterima", rp(b.total)]],
    columnStyles: { 1: right },
  });
  const lines = [];
  if (b.commissionType === "gaji_tetap") lines.push(`Rumus gaji tetap: ${salaryFormula(b, data)}`);
  lines.push(SALARY_NOTE);
  y = note(doc, y - 3, lines.join("\n"));

  y = sectionTitle(doc, y, "Rincian harian");
  y = table(doc, y, {
    head: [["Tanggal", "Transaksi", "Pendapatan", "Komisi"]],
    body: daily.length ? daily.map((d) => [dateLabel(d.date), String(d.count), rp(d.revenue), rp(d.commission)]) : [["Tidak ada transaksi", "", "", ""]],
    columnStyles: { 1: right, 2: right, 3: right },
  });

  if (corrections.length) {
    y = sectionTitle(doc, y, "Koreksi pada periode ini");
    y = correctionsTable(doc, y, corrections, true);
    y = note(doc, y - 3, "Angka di slip ini sudah memakai hasil koreksi. Slip yang dicetak sebelum koreksi tidak ikut berubah.");
  }

  y = ensureSpace(doc, y, 36);
  const w = doc.internal.pageSize.getWidth();
  doc.setFont("helvetica", "normal").setFontSize(9);
  doc.text("Diterima oleh,", M, y + 4);
  doc.text("Disetujui oleh,", w - M - 50, y + 4);
  doc.setDrawColor(...MUTED);
  doc.line(M, y + 26, M + 50, y + 26);
  doc.line(w - M - 50, y + 26, w - M, y + 26);
  doc.text(b.name, M, y + 31);
  doc.text(ORG_NAME, w - M - 50, y + 31);

  footer(doc, `Slip gaji ${b.name}`);
  return Buffer.from(doc.output("arraybuffer"));
}

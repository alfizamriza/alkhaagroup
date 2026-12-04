import "server-only";
import { COMMISSION_LABEL } from "@/lib/barber";
import { formatDateTime, formatRupiah } from "@/lib/format";
import type { BarberReportRow, ReportData } from "@/lib/report-data";
import { BUSINESS_FILTERS, rangeLabel, salaryFactorText, type ReportPeriod } from "@/lib/report-period";

export const ORG_NAME = "Alkhaa Group";

export const usahaLabel = (p: ReportPeriod) => BUSINESS_FILTERS.find((b) => b.value === p.usaha)?.label ?? "Semua";

/** "Desember 2026 (1 Des 2026 s.d. 31 Des 2026)" for month presets, the range alone otherwise. */
export const periodText = (p: ReportPeriod) => (p.month ? `${p.label} (${rangeLabel(p.from, p.to)})` : p.label);

export const generatedLabel = (now = new Date()) => `${formatDateTime(now)} WIB`;

export const fileStem = (p: ReportPeriod) => `laporan-alkhaa-${p.from}_${p.to}-${p.usaha}`;

export function slug(text: string) {
  return text.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tukang-cukur";
}

/** Commission rule as text: "Persen 20%", "Gaji tetap Rp 3.000.000/bulan". */
export function commissionText(b: BarberReportRow) {
  if (b.commissionType === "persen") return `${COMMISSION_LABEL.persen} ${b.commissionValue}%`;
  if (b.commissionType === "nominal_per_layanan") return `${COMMISSION_LABEL.nominal_per_layanan} ${formatRupiah(b.commissionValue)}`;
  return `${COMMISSION_LABEL.gaji_tetap} ${formatRupiah(b.commissionValue)}/bulan`;
}

/** "Rp 3.000.000 x (15/30 hari Nov 2026 + 31/31 hari Des 2026) = Rp 4.500.000", or "-" without fixed salary. */
export function salaryFormula(b: BarberReportRow, data: Pick<ReportData, "salaryParts">) {
  if (b.commissionType !== "gaji_tetap") return "-";
  return `${formatRupiah(b.commissionValue)} x (${salaryFactorText(data.salaryParts)}) = ${formatRupiah(b.salary)}`;
}

export const SALARY_NOTE =
  "Gaji tetap memakai nilai pada saat laporan dibuat. Komisi persen dan nominal diambil dari nilai yang tersimpan per item saat transaksi.";

export const occupancyFormula = (o: NonNullable<ReportData["occupancy"]>) =>
  `${o.occupied} hari-kamar terisi / (${o.rooms} kamar x ${o.days} hari) = ${o.rate.toLocaleString("id-ID")}%`;

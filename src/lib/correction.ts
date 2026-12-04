// Super Admin corrections: shared, client-safe helpers. The rules live in the database
// (correct_* functions, guard_correction); these only shape the UI. Migration 20261210.
import { monthLabel } from "./report-period";

export const REASON_MIN = 5;
export const REASON_MAX = 500;

/**
 * Warning when a correction touches a month that has already passed: its report, export and
 * pay slip change, while copies already printed or paid do not.
 */
export function pastMonthWarning(dates: (string | null | undefined)[], today: string): string | null {
  const thisMonth = today.slice(0, 7);
  const months = [...new Set(dates.filter((d): d is string => !!d).map((d) => d.slice(0, 7)))]
    .filter((m) => m < thisMonth)
    .sort();
  if (months.length === 0) return null;
  const names = months.map(monthLabel).join(" dan ");
  return `Data ini dari bulan yang sudah lewat. Laporan ${names} akan berubah. Slip gaji atau laporan yang sudah dicetak tidak ikut berubah.`;
}

export const CORRECTION_ACTION_LABEL = { ubah: "Ubah", hapus: "Hapus", batal: "Batalkan" } as const;

export const CORRECTION_TABLE_LABEL: Record<string, string> = {
  barber_transactions: "Transaksi barber",
  transaction_items: "Item transaksi",
  rent_payments: "Pembayaran kost",
  rent_invoices: "Tagihan kost",
  expenses: "Pengeluaran",
};

/** One-line description of a correction, e.g. "Hapus transaksi barber (data 3 Nov 2026)". */
export function correctionTitle(c: { table: string; action: keyof typeof CORRECTION_ACTION_LABEL; dataDate: string; newDataDate: string | null }) {
  const what = (CORRECTION_TABLE_LABEL[c.table] ?? c.table).toLowerCase();
  const date = (iso: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
  const moved = c.newDataDate ? `, pindah ke ${date(c.newDataDate)}` : "";
  return `${CORRECTION_ACTION_LABEL[c.action]} ${what} (data ${date(c.dataDate)}${moved})`;
}

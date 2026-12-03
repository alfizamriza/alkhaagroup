// SAMPLE DATA for the Tahap 0 style reference only.
// Replaced by v_monthly_summary, v_rent_invoices, v_low_stock, etc. in Tahap 5.
import type { StatusTone } from "@/components/ui/status-dot";

export const monthSummary = {
  monthLabel: "Desember 2026",
  income: 18_450_000,
  expense: 6_120_000,
  profit: 12_330_000,
};

export const today = {
  barberIncome: 1_240_000,
  barberTransactions: 17,
};

export const businesses = [
  {
    key: "barber",
    name: "TRJ Barbershop",
    income: 9_650_000,
    expense: 3_870_000,
    note: "212 transaksi bulan ini",
  },
  {
    key: "kost",
    name: "Kost",
    income: 8_800_000,
    expense: 2_250_000,
    note: "7 dari 10 kamar terisi",
  },
] as const;

export const rooms = { total: 10, occupied: 7, empty: 2, repair: 1 };

// Last 6 months, total income (barber + kost).
export const monthlyIncome = [
  { month: "Jul", value: 14_200_000 },
  { month: "Agu", value: 15_100_000 },
  { month: "Sep", value: 13_800_000 },
  { month: "Okt", value: 16_400_000 },
  { month: "Nov", value: 17_050_000 },
  { month: "Des", value: 18_450_000 },
];

export const overdueInvoices = [
  { id: "1", tenant: "Rizky Pratama", room: "Kamar 03", amount: 850_000, daysLate: 6, tone: "warn" as StatusTone, label: "Telat" },
  { id: "2", tenant: "Dewi Lestari", room: "Kamar 07", amount: 400_000, daysLate: 2, tone: "warn" as StatusTone, label: "Sebagian" },
  { id: "3", tenant: "Andi Saputra", room: "Kamar 09", amount: 900_000, daysLate: 0, tone: "danger" as StatusTone, label: "Belum bayar" },
];

export const lowStock = [
  { id: "1", name: "Cat rambut hitam", qty: 2, unit: "botol" },
  { id: "2", name: "Hair tonic", qty: 1, unit: "botol" },
];

export const bookingsToday = [
  { id: "1", customer: "Fajar", service: "TRJ Gentleman", time: "14.00", barber: "Bima", tone: "ok" as StatusTone, label: "Dikonfirmasi" },
  { id: "2", customer: "Hendra", service: "TRJ Cut", time: "15.30", barber: "Tanpa preferensi", tone: "warn" as StatusTone, label: "Menunggu" },
  { id: "3", customer: "Yoga", service: "Smoothing", time: "17.00", barber: "Raka", tone: "warn" as StatusTone, label: "Menunggu" },
];

export const roomCards = [
  { id: "1", number: "01", type: "AC", price: 1_200_000, period: "bulan", tone: "ok" as StatusTone, label: "Terisi" },
  { id: "2", number: "04", type: "Standar", price: 850_000, period: "bulan", tone: "neutral" as StatusTone, label: "Kosong" },
  { id: "3", number: "08", type: "Premium", price: 16_000_000, period: "tahun", tone: "danger" as StatusTone, label: "Perbaikan" },
];

// Intentionally empty, to show the empty state.
export const contractsEnding: { id: string; tenant: string; date: string }[] = [];

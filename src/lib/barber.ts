// Barber commission labels. Client-safe. The commission itself is computed ONLY by the
// database trigger prepare_transaction_item(); nothing here is used for real transactions.
import type { Database } from "@/types/database";
import { formatRupiah } from "./format";

export type CommissionType = Database["public"]["Enums"]["commission_type"];

export const COMMISSION_LABEL: Record<CommissionType, string> = {
  persen: "Persen",
  nominal_per_layanan: "Nominal per layanan",
  gaji_tetap: "Gaji tetap",
};

export const COMMISSION_OPTIONS = (Object.keys(COMMISSION_LABEL) as CommissionType[]).map((v) => ({
  value: v,
  label: COMMISSION_LABEL[v],
}));

/** Field label for the value, per type. */
export const COMMISSION_VALUE_LABEL: Record<CommissionType, string> = {
  persen: "Persentase (%)",
  nominal_per_layanan: "Nominal per layanan",
  gaji_tetap: "Gaji per bulan",
};

/** "40%", "Rp 15.000 / layanan", "Gaji Rp 2.000.000 / bulan" */
export function describeCommission(type: CommissionType, value: number): string {
  if (type === "persen") return `${new Intl.NumberFormat("id-ID").format(value)}%`;
  if (type === "nominal_per_layanan") return `${formatRupiah(value)} / layanan`;
  return `Gaji ${formatRupiah(value)} / bulan`;
}

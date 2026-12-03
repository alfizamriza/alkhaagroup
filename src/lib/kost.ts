// Kost labels shared by pages. Client-safe.
import type { Database } from "@/types/database";

export type RentPeriod = Database["public"]["Enums"]["rent_period"];
export type RoomStatus = Database["public"]["Enums"]["room_status"];

export const PERIOD_LABEL: Record<RentPeriod, string> = { bulanan: "Per bulan", tahunan: "Per tahun" };
export const PERIOD_OPTIONS = [
  { value: "bulanan", label: "Per bulan" },
  { value: "tahunan", label: "Per tahun" },
];

export const ROOM_STATUS: Record<RoomStatus, { label: string; tone: "ok" | "neutral" | "danger" }> = {
  terisi: { label: "Terisi", tone: "ok" },
  kosong: { label: "Kosong", tone: "neutral" },
  perbaikan: { label: "Perbaikan", tone: "danger" },
};

/** Tenant document types, stored in media_files.caption; "foto" uses kind 'foto', the rest 'dokumen'. */
export const TENANT_DOC_TYPES = [
  { value: "ktp", label: "KTP" },
  { value: "perjanjian", label: "Perjanjian sewa" },
  { value: "foto", label: "Foto" },
  { value: "lainnya", label: "Lainnya" },
] as const;
export type TenantDocType = (typeof TENANT_DOC_TYPES)[number]["value"];
export const MAX_PDF_BYTES = 10 * 1024 * 1024;

/** One room on the kost map (2D and 3D), from v_room_map. */
export type MapRoom = {
  id: string;
  number: string;
  floor: number;
  status: RoomStatus;
  tenantName: string | null;
  overdue: boolean;
};

/** Map tone + label: occupied rooms with an overdue invoice are highlighted (lime card, warn dot). */
export function roomTone(r: MapRoom): { tone: "ok" | "neutral" | "danger" | "warn"; label: string } {
  if (r.status === "terisi" && r.overdue) return { tone: "warn", label: "Terisi, ada tagihan telat" };
  return ROOM_STATUS[r.status];
}

export type InvoiceStatus = Database["public"]["Enums"]["invoice_status"];
export const INVOICE_STATUS: Record<InvoiceStatus, { label: string; tone: "ok" | "neutral" | "warn" }> = {
  lunas: { label: "Lunas", tone: "ok" },
  sebagian: { label: "Sebagian", tone: "warn" },
  belum_bayar: { label: "Belum bayar", tone: "neutral" },
};
export const INVOICE_FILTERS = [
  { value: "belum", label: "Belum lunas" },
  { value: "telat", label: "Telat" },
  { value: "lunas", label: "Lunas" },
  { value: "semua", label: "Semua" },
] as const;
export type InvoiceFilter = (typeof INVOICE_FILTERS)[number]["value"];
/** Admin kost may record payments up to this many days back (RLS payments_kost_insert). */
export const PAYMENT_DAYS_BACK = 7;
/** Contracts ending within this many days are listed as reminders. */
export const CONTRACT_REMINDER_DAYS = 30;

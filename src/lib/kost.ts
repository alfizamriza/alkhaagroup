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

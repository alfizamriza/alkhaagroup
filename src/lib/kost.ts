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

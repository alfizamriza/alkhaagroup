import "server-only";
import type { CommissionType } from "@/lib/barber";
import { createClient } from "@/lib/supabase/server";

export type BarberRow = {
  id: string;
  name: string;
  phone: string | null;
  photoPath: string | null;
  commissionType: CommissionType;
  commissionValue: number;
  isActive: boolean;
};

export async function loadBarbers(onlyId?: string): Promise<BarberRow[]> {
  const supabase = await createClient();
  let q = supabase
    .from("barbers")
    .select("id, name, phone, photo_path, commission_type, commission_value, is_active")
    .order("name");
  if (onlyId) q = q.eq("id", onlyId);
  const { data, error } = await q;
  if (error) throw new Error("Gagal memuat tukang cukur.");
  return (data ?? []).map((b) => ({
    id: b.id,
    name: b.name,
    phone: b.phone,
    photoPath: b.photo_path,
    commissionType: b.commission_type,
    commissionValue: Number(b.commission_value),
    isActive: b.is_active,
  }));
}

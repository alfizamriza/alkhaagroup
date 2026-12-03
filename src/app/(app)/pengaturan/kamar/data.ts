import "server-only";
import type { RentPeriod, RoomStatus } from "@/lib/kost";
import { createClient } from "@/lib/supabase/server";

export type RoomRow = {
  id: string;
  roomNumber: string;
  floor: number;
  sortOrder: number;
  roomTypeId: string | null;
  roomTypeName: string | null;
  price: number;
  pricePeriod: RentPeriod;
  status: RoomStatus;
  description: string | null;
  isActive: boolean;
  facilityIds: string[];
  facilityNames: string[];
  photos: { id: string; path: string }[];
};

export type RoomTypeOption = { id: string; name: string; basePrice: number; basePeriod: RentPeriod; isActive: boolean };
export type FacilityOption = { id: string; name: string };

/** Rooms (optionally one), with type, facilities and photo paths. Super Admin pages only. */
export async function loadRooms(onlyId?: string) {
  const supabase = await createClient();

  let roomsQuery = supabase
    .from("rooms")
    .select(
      "id, room_number, floor, sort_order, room_type_id, price, price_period, status, description, is_active, room_types(name), room_facilities(facility_id, facilities(name))",
    )
    .order("floor")
    .order("sort_order")
    .order("room_number");
  if (onlyId) roomsQuery = roomsQuery.eq("id", onlyId);

  let mediaQuery = supabase
    .from("media_files")
    .select("id, ref_id, storage_path")
    .eq("ref_table", "rooms")
    .eq("kind", "foto")
    .order("created_at");
  if (onlyId) mediaQuery = mediaQuery.eq("ref_id", onlyId);

  const [rooms, media, types, facilities] = await Promise.all([
    roomsQuery,
    mediaQuery,
    supabase.from("room_types").select("id, name, base_price, base_period, is_active").order("name"),
    supabase.from("facilities").select("id, name").order("name"),
  ]);
  if (rooms.error || media.error || types.error || facilities.error) {
    throw new Error("Gagal memuat data kamar.");
  }

  const photosByRoom = new Map<string, { id: string; path: string }[]>();
  for (const m of media.data ?? []) {
    if (!m.ref_id) continue;
    const list = photosByRoom.get(m.ref_id) ?? [];
    list.push({ id: m.id, path: m.storage_path });
    photosByRoom.set(m.ref_id, list);
  }

  const roomRows: RoomRow[] = (rooms.data ?? []).map((r) => ({
    id: r.id,
    roomNumber: r.room_number,
    floor: r.floor,
    sortOrder: r.sort_order,
    roomTypeId: r.room_type_id,
    roomTypeName: r.room_types?.name ?? null,
    price: Number(r.price),
    pricePeriod: r.price_period,
    status: r.status,
    description: r.description,
    isActive: r.is_active,
    facilityIds: (r.room_facilities ?? []).map((f) => f.facility_id),
    facilityNames: (r.room_facilities ?? []).map((f) => f.facilities?.name ?? "").filter(Boolean).sort(),
    photos: photosByRoom.get(r.id) ?? [],
  }));

  const typeOptions: RoomTypeOption[] = (types.data ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    basePrice: Number(t.base_price),
    basePeriod: t.base_period,
    isActive: t.is_active,
  }));

  return { rooms: roomRows, types: typeOptions, facilities: (facilities.data ?? []) as FacilityOption[] };
}

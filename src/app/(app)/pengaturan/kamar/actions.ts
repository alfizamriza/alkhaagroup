"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, isUniqueViolation, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

const PATH = "/pengaturan/kamar";

const intField = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, { error: `${label} harus berupa angka bulat.` })
    .transform(Number)
    .pipe(
      z
        .number()
        .min(min, { error: `${label} minimal ${min}.` })
        .max(max, { error: `${label} maksimal ${max}.` }),
    );

const schema = z.object({
  id: fields.uuid().optional(),
  room_number: z
    .string()
    .trim()
    .min(1, { error: "Nomor kamar wajib diisi." })
    .max(10, { error: "Nomor kamar maksimal 10 karakter." }),
  floor: intField("Lantai", 1, 50),
  sort_order: z.union([z.literal("").transform(() => null), intField("Urutan", 0, 9999)]),
  room_type_id: z.union([z.literal("").transform(() => null), fields.uuid("Tipe kamar")]),
  price: fields.rupiah("Harga sewa"),
  price_period: z.enum(["bulanan", "tahunan"], { error: "Pilih periode." }),
  status: z.enum(["kosong", "perbaikan"], { error: "Status tidak valid." }),
  description: fields.optionalText(500),
  facility_ids: z.array(fields.uuid("Fasilitas")).max(50),
});

export async function saveRoom(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const parsed = schema.safeParse({
    id: fd.get("id") || undefined,
    room_number: fd.get("room_number") ?? "",
    floor: fd.get("floor") ?? "",
    sort_order: fd.get("sort_order") ?? "",
    room_type_id: fd.get("room_type_id") ?? "",
    price: fd.get("price") ?? "",
    price_period: fd.get("price_period"),
    status: fd.get("status") ?? "kosong",
    description: fd.get("description") ?? "",
    facility_ids: fd.getAll("facility_ids").map(String),
  });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error) };
  const { id, facility_ids, status, sort_order, ...rest } = parsed.data;

  // Default display order: the room number when it is numeric ("3" -> 3).
  const order = sort_order ?? (/^\d+$/.test(rest.room_number) ? Number(rest.room_number) : 0);
  const supabase = await createClient();

  let roomId = id;
  if (id) {
    const { data: current } = await supabase.from("rooms").select("status").eq("id", id).maybeSingle();
    if (!current) return { message: "Kamar tidak ditemukan." };
    // terisi/kosong follow tenants (trigger). Only kosong <-> perbaikan is manual, and never on an occupied room.
    const row =
      current.status === "terisi"
        ? { ...rest, sort_order: order }
        : { ...rest, sort_order: order, status };
    if (current.status === "terisi" && status === "perbaikan") {
      return { fieldErrors: { status: "Kamar sedang terisi. Selesaikan penghuni dulu." } };
    }
    const { error } = await supabase.from("rooms").update(row).eq("id", id);
    if (isUniqueViolation(error)) return { fieldErrors: { room_number: "Nomor kamar sudah dipakai." } };
    if (error) return { message: "Gagal menyimpan kamar." };
  } else {
    const { data, error } = await supabase
      .from("rooms")
      .insert({ ...rest, sort_order: order, status })
      .select("id")
      .single();
    if (isUniqueViolation(error)) return { fieldErrors: { room_number: "Nomor kamar sudah dipakai." } };
    if (error || !data) return { message: "Gagal menyimpan kamar." };
    roomId = data.id;
  }

  // Sync facilities: remove unchecked, add new.
  const { data: existing, error: exErr } = await supabase
    .from("room_facilities")
    .select("facility_id")
    .eq("room_id", roomId!);
  if (exErr) return { message: "Kamar tersimpan, tetapi fasilitas gagal diperbarui." };
  const have = new Set((existing ?? []).map((r) => r.facility_id));
  const want = new Set(facility_ids);
  const toRemove = [...have].filter((f) => !want.has(f));
  const toAdd = [...want].filter((f) => !have.has(f));
  if (toRemove.length) {
    const { error } = await supabase
      .from("room_facilities")
      .delete()
      .eq("room_id", roomId!)
      .in("facility_id", toRemove);
    if (error) return { message: "Kamar tersimpan, tetapi fasilitas gagal diperbarui." };
  }
  if (toAdd.length) {
    const { error } = await supabase
      .from("room_facilities")
      .insert(toAdd.map((facility_id) => ({ room_id: roomId!, facility_id })));
    if (error) return { message: "Kamar tersimpan, tetapi fasilitas gagal diperbarui." };
  }

  revalidatePath(PATH);
  revalidatePath(`${PATH}/${roomId}`);
  return { ok: true, message: id ? `Kamar ${rest.room_number} diperbarui.` : `Kamar ${rest.room_number} ditambahkan.` };
}

export async function toggleRoom(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const id = fields.uuid().safeParse(fd.get("id"));
  const active = fields.bool().safeParse(fd.get("active"));
  if (!id.success || !active.success) return { message: "Data tidak valid." };

  const supabase = await createClient();
  const { data: room } = await supabase.from("rooms").select("status").eq("id", id.data).maybeSingle();
  if (!room) return { message: "Kamar tidak ditemukan." };
  if (!active.data && room.status === "terisi") {
    return { message: "Kamar masih terisi. Selesaikan penghuni dulu." };
  }
  const { data, error } = await supabase
    .from("rooms")
    .update({ is_active: active.data })
    .eq("id", id.data)
    .select("id");
  if (error || !data?.length) return { message: "Gagal mengubah status kamar." };

  revalidatePath(PATH);
  revalidatePath(`${PATH}/${id.data}`);
  return { ok: true, message: active.data ? "Kamar diaktifkan." : "Kamar dinonaktifkan." };
}

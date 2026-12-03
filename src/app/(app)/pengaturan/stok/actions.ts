"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, isUniqueViolation, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { formatQty } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

// stock_items.quantity is changed ONLY by the trigger apply_stock_movement() (CLAUDE.md rule 7).
// These actions never write quantity; they insert stock_movements rows.

const PATH = "/pengaturan/stok";
const toCents = (n: number) => Math.round(n * 100);

const itemSchema = z.object({
  id: fields.uuid().optional(),
  name: fields.name("Nama item", 80),
  unit: fields.name("Satuan", 20),
  min_quantity: fields.decimal("Stok minimum", { allowZero: true }),
});

export async function saveStockItem(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const parsed = itemSchema.safeParse({
    id: fd.get("id") || undefined,
    name: fd.get("name"),
    unit: fd.get("unit"),
    min_quantity: fd.get("min_quantity"),
  });
  // Initial stock: only when creating, optional, recorded as a 'masuk' movement.
  const initialRaw = String(fd.get("initial_qty") ?? "").trim();
  const initial = !parsed.success || parsed.data.id || initialRaw === ""
    ? null
    : fields.decimal("Stok awal", { allowZero: true }).safeParse(initialRaw);
  const fieldErrors = {
    ...(parsed.success ? {} : fieldErrorsOf(parsed.error)),
    ...(initial && !initial.success ? { initial_qty: initial.error.issues[0]?.message } : {}),
  };
  if (!parsed.success || (initial && !initial.success)) return { fieldErrors };

  const { id, ...row } = parsed.data;
  const supabase = await createClient();
  const { data, error } = id
    ? await supabase.from("stock_items").update(row).eq("id", id).select("id")
    : await supabase.from("stock_items").insert(row).select("id");
  if (isUniqueViolation(error)) return { fieldErrors: { name: "Nama item sudah dipakai." } };
  if (error || !data?.length) return { message: "Gagal menyimpan item stok." };

  if (!id && initial?.success && initial.data > 0) {
    const { error: mErr } = await supabase
      .from("stock_movements")
      .insert({ item_id: data[0].id, movement_type: "masuk", qty: initial.data, notes: "Stok awal" });
    if (mErr) {
      revalidatePath(PATH);
      return { ok: true, message: `${row.name} ditambahkan, tetapi stok awal gagal dicatat. Catat lewat "Stok Masuk".` };
    }
  }
  revalidatePath(PATH);
  return { ok: true, message: id ? "Item stok diperbarui." : `${row.name} ditambahkan.` };
}

export async function toggleStockItem(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const id = fields.uuid().safeParse(fd.get("id"));
  const active = fields.bool().safeParse(fd.get("active"));
  if (!id.success || !active.success) return { message: "Data tidak valid." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("stock_items").update({ is_active: active.data }).eq("id", id.data).select("id");
  if (error || !data?.length) return { message: "Gagal mengubah status item." };
  revalidatePath(PATH);
  return { ok: true, message: active.data ? "Item diaktifkan." : "Item dinonaktifkan." };
}

const movementSchema = z.object({
  item_id: fields.uuid("Item"),
  movement_type: z.enum(["masuk", "keluar", "koreksi"], { error: "Pilih jenis pergerakan." }),
  notes: fields.optionalText(200),
});

export async function recordStockMovement(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const parsed = movementSchema.safeParse({
    item_id: fd.get("item_id"),
    movement_type: fd.get("movement_type"),
    notes: fd.get("notes") ?? "",
  });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error), message: "Data tidak valid." };
  const { item_id, movement_type, notes } = parsed.data;

  const amount = (movement_type === "koreksi"
    ? fields.decimal("Jumlah hasil hitung", { allowZero: true })
    : fields.decimal("Jumlah")
  ).safeParse(fd.get("qty") ?? "");
  const fieldErrors: Record<string, string | undefined> = {};
  if (!amount.success) fieldErrors.qty = amount.error.issues[0]?.message;
  if (movement_type === "koreksi" && !notes) fieldErrors.notes = "Alasan koreksi wajib diisi.";
  if (!amount.success || fieldErrors.notes) return { fieldErrors };

  // Fresh read at save time: the stock check and correction delta never use numbers from the form.
  const supabase = await createClient();
  const { data: item, error: readErr } = await supabase
    .from("stock_items")
    .select("name, unit, quantity, is_active")
    .eq("id", item_id)
    .maybeSingle();
  if (readErr || !item) return { message: "Item stok tidak ditemukan." };
  if (!item.is_active) return { message: "Item nonaktif. Aktifkan dulu untuk mencatat pergerakan." };
  const current = Number(item.quantity);

  let qty = amount.data;
  if (movement_type === "keluar" && toCents(qty) > toCents(current)) {
    return { fieldErrors: { qty: `Melebihi stok. Sisa ${formatQty(current)} ${item.unit}.` } };
  }
  if (movement_type === "koreksi") {
    const delta = (toCents(amount.data) - toCents(current)) / 100;
    if (delta === 0) return { fieldErrors: { qty: `Sama dengan stok sekarang (${formatQty(current)} ${item.unit}). Tidak perlu koreksi.` } };
    qty = delta;
  }

  const { error } = await supabase.from("stock_movements").insert({ item_id, movement_type, qty, notes });
  if (error) return { message: "Gagal mencatat pergerakan stok." };

  revalidatePath(PATH);
  const label =
    movement_type === "masuk"
      ? `Stok masuk ${formatQty(qty)} ${item.unit}`
      : movement_type === "keluar"
        ? `Stok keluar ${formatQty(qty)} ${item.unit}`
        : `Koreksi ${qty > 0 ? "+" : ""}${formatQty(qty)} ${item.unit}`;
  return { ok: true, message: `${label} untuk ${item.name} dicatat.` };
}

export type StockMovementRow = {
  id: string;
  type: "masuk" | "keluar" | "koreksi";
  qty: number;
  notes: string | null;
  createdAt: string;
  by: string | null;
};

/** Last 20 movements of one item (read with the user's session, RLS applies). */
export async function getStockHistory(itemId: string): Promise<{ rows: StockMovementRow[] } | { error: string }> {
  await requireRole("super_admin");
  if (!z.uuid().safeParse(itemId).success) return { error: "Data tidak valid." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_movements")
    .select("id, movement_type, qty, notes, created_at, profiles(full_name)")
    .eq("item_id", itemId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) return { error: "Gagal memuat riwayat." };
  return {
    rows: (data ?? []).map((m) => ({
      id: m.id,
      type: m.movement_type,
      qty: Number(m.qty),
      notes: m.notes,
      createdAt: m.created_at,
      by: (m.profiles as { full_name: string } | null)?.full_name ?? null,
    })),
  };
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import type { CommissionType } from "@/lib/barber";
import { createClient } from "@/lib/supabase/server";

// Commission is computed by the DB trigger prepare_transaction_item() (not changed here).
// These actions only store the settings; changes apply to NEW transactions only.

const PATH = "/pengaturan/tukang-cukur";
const TYPES = ["persen", "nominal_per_layanan", "gaji_tetap"] as const;

/** Parse the commission value by type: percent 0–100 (2 decimals), rupiah >= 0 (whole). */
function parseCommission(type: unknown, raw: unknown) {
  const t = z.enum(TYPES, { error: "Pilih jenis bagi hasil." }).safeParse(type);
  if (!t.success) return { error: { commission_type: "Pilih jenis bagi hasil." } } as const;
  const text = String(raw ?? "").trim();
  if (t.data === "persen") {
    const v = fields.decimal("Persentase", { allowZero: true }).safeParse(text);
    if (!v.success) return { error: { commission_value: v.error.issues[0]?.message } } as const;
    if (v.data > 100) return { error: { commission_value: "Persentase maksimal 100." } } as const;
    return { type: t.data as CommissionType, value: v.data } as const;
  }
  const digits = text.replace(/[.\s]/g, "");
  if (!/^\d+$/.test(digits)) return { error: { commission_value: "Nilai harus berupa angka." } } as const;
  const n = Number(digits);
  if (n > 9_999_999_999) return { error: { commission_value: "Nilai terlalu besar." } } as const;
  return { type: t.data as CommissionType, value: n } as const;
}

const barberSchema = z.object({
  id: fields.uuid().optional(),
  name: fields.name("Nama", 80),
  phone: z
    .string()
    .trim()
    .refine((v) => v === "" || /^[0-9+\-\s]{8,20}$/.test(v), { error: "Nomor kontak tidak valid (8–20 digit)." })
    .transform((v) => (v === "" ? null : v)),
});

export async function saveBarber(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const parsed = barberSchema.safeParse({
    id: fd.get("id") || undefined,
    name: fd.get("name"),
    phone: fd.get("phone") ?? "",
  });
  const commission = parseCommission(fd.get("commission_type"), fd.get("commission_value"));
  const fieldErrors = {
    ...(parsed.success ? {} : fieldErrorsOf(parsed.error)),
    ...("error" in commission ? commission.error : {}),
  };
  if (!parsed.success || "error" in commission) return { fieldErrors };

  const { id, ...rest } = parsed.data;
  const row = { ...rest, commission_type: commission.type, commission_value: commission.value };
  const supabase = await createClient();
  const { data, error } = id
    ? await supabase.from("barbers").update(row).eq("id", id).select("id")
    : await supabase.from("barbers").insert(row).select("id");
  if (error || !data?.length) return { message: "Gagal menyimpan tukang cukur." };

  revalidatePath(PATH);
  revalidatePath(`${PATH}/${data[0].id}`);
  return { ok: true, message: id ? "Tukang cukur diperbarui." : `${row.name} ditambahkan.` };
}

export async function toggleBarber(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const id = fields.uuid().safeParse(fd.get("id"));
  const active = fields.bool().safeParse(fd.get("active"));
  if (!id.success || !active.success) return { message: "Data tidak valid." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("barbers").update({ is_active: active.data }).eq("id", id.data).select("id");
  if (error || !data?.length) return { message: "Gagal mengubah status tukang cukur." };
  revalidatePath(PATH);
  revalidatePath(`${PATH}/${id.data}`);
  return { ok: true, message: active.data ? "Tukang cukur diaktifkan." : "Tukang cukur dinonaktifkan." };
}

/** Per-category override: mode "default" removes it, "custom" upserts type + value. */
export async function saveCategoryCommission(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const barberId = fields.uuid().safeParse(fd.get("barber_id"));
  const categoryId = fields.uuid().safeParse(fd.get("category_id"));
  if (!barberId.success || !categoryId.success) return { message: "Data tidak valid." };
  const supabase = await createClient();

  if (fd.get("mode") === "default") {
    const { error } = await supabase
      .from("barber_category_commissions")
      .delete()
      .eq("barber_id", barberId.data)
      .eq("category_id", categoryId.data);
    if (error) return { message: "Gagal menyimpan pengaturan kategori." };
  } else {
    const commission = parseCommission(fd.get("commission_type"), fd.get("commission_value"));
    if ("error" in commission) return { fieldErrors: commission.error };
    const { error } = await supabase.from("barber_category_commissions").upsert({
      barber_id: barberId.data,
      category_id: categoryId.data,
      commission_type: commission.type,
      commission_value: commission.value,
    });
    if (error?.code === "23503") return { message: "Tukang cukur atau kategori tidak ditemukan." };
    if (error) return { message: "Gagal menyimpan pengaturan kategori." };
  }

  revalidatePath(`${PATH}/${barberId.data}`);
  revalidatePath(PATH);
  return { ok: true, message: "Bagi hasil per kategori disimpan." };
}

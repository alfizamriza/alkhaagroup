// Direct database checks (publishable key + login, RLS applies) for kasir and admin kost.
// Called from master.mjs while the test accounts are active. Not a test file of its own.
import { check, db } from "../lib.mjs";

const denied = (r) => !!r.error || (Array.isArray(r.data) && r.data.length === 0);
const count = async (s, t) => {
  const r = await s.from(t).select("*", { count: "exact", head: true });
  return r.error ? `err:${r.error.code}` : r.count;
};

export async function rlsChecks(creds) {
  const kasir = await db(creds.kasir);
  const kost = await db(creds.kost);

  // Tahap 1: profiles and cross-role reads
  check("kasir: profiles hanya milik sendiri", (await count(kasir, "profiles")) === 1);
  check("admin kost: profiles hanya milik sendiri", (await count(kost, "profiles")) === 1);
  for (const t of ["barbers", "tenants", "rent_invoices", "stock_items", "activity_logs"]) {
    const n = await count(kasir, t);
    check(`kasir tidak bisa baca ${t}`, n === 0, String(n));
  }
  for (const t of ["barber_transactions", "barbers", "activity_logs"]) {
    const n = await count(kost, t);
    check(`admin kost tidak bisa baca ${t}`, n === 0, String(n));
  }
  const up = await kasir.from("profiles").update({ role: "super_admin" }).eq("id", kasir.uid).select("id");
  check("kasir tidak bisa menaikkan role sendiri", !up.error && up.data.length === 0, up.error?.message ?? `rows ${up.data.length}`);

  // Tahap 2A: master data is Super Admin only
  for (const [who, s] of [["kasir", kasir], ["admin kost", kost]]) {
    check(`${who} tidak bisa tambah metode bayar`, denied(await s.from("payment_methods").insert({ name: "UJI RLS-X" }).select()));
    check(`${who} tidak bisa tambah kategori`, denied(await s.from("expense_categories").insert({ business: "kost", name: "UJI RLS-X" }).select()));
    check(`${who} tidak bisa tambah tipe kamar`, denied(await s.from("room_types").insert({ name: "UJI RLS-X", base_price: 1 }).select()));
    check(`${who} tidak bisa tambah fasilitas`, denied(await s.from("facilities").insert({ name: "UJI RLS-X" }).select()));
    check(`${who} tidak bisa tambah kamar`, denied(await s.from("rooms").insert({ room_number: "UJI RLS-X", price: 1 }).select()));
    check(`${who} tidak bisa ubah metode bayar`, denied(await s.from("payment_methods").update({ name: "UJI RLS-HACK" }).eq("name", "Tunai").select()));
    check(`${who} tidak bisa ubah harga kamar`, denied(await s.from("rooms").update({ price: 1 }).neq("room_number", "").select()));
  }
  check("kasir tidak bisa baca kamar", (await kasir.from("rooms").select("id")).data?.length === 0);
}

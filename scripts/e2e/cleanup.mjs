// Removes every piece of test data ("UJI ..." rows, uploads by the test accounts) and puts the
// test accounts back to inactive. Idempotent: safe to run before and after every test.
//
// Uses the service-role client (SUPABASE_SECRET_KEY) ON PURPOSE: test data must be removable even
// where the app itself forbids deletes (e.g. a Super Admin cannot delete a barber transaction once
// guard_correction exists). It never touches rows that are not test data.
import { admin, creds } from "./lib.mjs";

const NONE = "00000000-0000-0000-0000-000000000000";
const ids = (r) => (r.data ?? []).map((x) => x.id);
const orNone = (a) => (a.length ? a : [NONE]);

async function step(label, query) {
  const r = await query;
  if (r.error) throw new Error(`cleanup ${label}: ${r.error.message}`);
  const n = r.data?.length ?? 0;
  if (n) console.log(`cleanup  ${label}: ${n}`);
}

async function removeFolder(s, bucket, folder) {
  const files = (await s.storage.from(bucket).list(folder, { limit: 1000 })).data ?? [];
  const paths = files.filter((f) => f.id).map((f) => `${folder}/${f.name}`);
  if (paths.length) {
    const r = await s.storage.from(bucket).remove(paths);
    if (r.error) throw new Error(`cleanup ${bucket}/${folder}: ${r.error.message}`);
    console.log(`cleanup  file ${bucket}/${folder}: ${paths.length}`);
  }
}

/** Auth user ids of the two test accounts (null if the account does not exist yet). */
export async function testAccountIds(s = admin()) {
  const found = {};
  for (let page = 1; page < 50; page++) {
    const { data, error } = await s.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listUsers: ${error.message}`);
    for (const u of data.users) {
      for (const k of ["kasir", "kost"]) if (u.email?.toLowerCase() === creds[k].email.toLowerCase()) found[k] = u.id;
    }
    if (data.users.length < 200) break;
  }
  return { kasir: found.kasir ?? null, kost: found.kost ?? null };
}

/**
 * Same effect as setActive(false) in src/app/(app)/pengaturan/akun/actions.ts, plus the original
 * role and name (a test that stops halfway may leave the role-change round trip unfinished).
 */
export async function deactivateTestAccounts(s = admin()) {
  const acc = await testAccountIds(s);
  const role = { kasir: "kasir_barber", kost: "admin_kost" };
  for (const k of ["kasir", "kost"]) {
    const id = acc[k];
    if (!id) continue;
    const want = { is_active: false, role: role[k], full_name: creds[k].name };
    const { data: cur } = await s.from("profiles").select("is_active, role, full_name").eq("id", id).maybeSingle();
    // Update only when something differs, so a clean run adds no activity-log rows.
    if (cur && Object.keys(want).some((f) => cur[f] !== want[f])) {
      const { error } = await s.from("profiles").update(want).eq("id", id);
      if (error) throw new Error(`deactivate profile: ${error.message}`);
    }
    const r = await s.auth.admin.updateUserById(id, { ban_duration: "876000h" });
    if (r.error) throw new Error(`deactivate auth: ${r.error.message}`);
  }
}

/**
 * @param {{ settings?: { key: string, value: unknown }[] }} opts
 *   settings: app_settings rows from the snapshot taken before the test, restored afterwards.
 */
export async function cleanup({ settings } = {}) {
  const s = admin();
  const acc = await testAccountIds(s);
  const testUsers = [acc.kasir, acc.kost].filter(Boolean);

  // ---- barber ----
  // Transactions first: barber_transactions.booking_id references bookings.
  const barberIds = ids(await s.from("barbers").select("id").like("name", "UJI %"));
  const bookingIds = ids(await s.from("bookings").select("id").like("customer_name", "UJI %"));
  // QRIS Midtrans orders of UJI barbers or made by the test accounts (barbers FK has no cascade).
  await step("QRIS Midtrans UJI", s.from("midtrans_payments").delete().in("barber_id", orNone(barberIds)).select("id"));
  await step("QRIS Midtrans akun uji", s.from("midtrans_payments").delete().in("created_by", orNone(testUsers)).select("id"));
  await step("transaksi UJI (+item)", s.from("barber_transactions").delete().in("barber_id", orNone(barberIds)).select("id"));
  await step("transaksi dari booking UJI (+item)", s.from("barber_transactions").delete().in("booking_id", orNone(bookingIds)).select("id"));
  await step("booking UJI", s.from("bookings").delete().in("id", orNone(bookingIds)).select("id"));
  await step("bagi hasil kategori UJI", s.from("barber_category_commissions").delete().in("barber_id", orNone(barberIds)).select("barber_id"));
  for (const id of barberIds) await removeFolder(s, "gallery", `barber/barbers/${id}`);
  await step("tukang cukur UJI", s.from("barbers").delete().in("id", orNone(barberIds)).select("id"));
  // CRM (migration 20261214): reminders go with the customer (on delete cascade).
  await step("pelanggan UJI (+pengingat)", s.from("customers").delete().like("name", "UJI %").select("id"));
  await step("template pesan UJI", s.from("message_templates").delete().like("name", "UJI %").select("id"));
  await step("layanan UJI", s.from("services").delete().like("name", "UJI %").select("id"));
  await step("kategori layanan UJI", s.from("service_categories").delete().like("name", "UJI %").select("id"));
  await step("item stok UJI (+pergerakan)", s.from("stock_items").delete().like("name", "UJI %").select("id"));

  // ---- kost ----
  const roomIds = [
    ...ids(await s.from("rooms").select("id").like("room_number", "UJ%").eq("description", "UJI")),
    ...ids(await s.from("rooms").select("id").in("room_number", ["U1", "U2"])),
  ];
  const tenIds = ids(await s.from("tenants").select("id").in("room_id", orNone(roomIds)));
  const invIds = ids(await s.from("rent_invoices").select("id").in("tenant_id", orNone(tenIds)));
  await step("pembayaran UJI", s.from("rent_payments").delete().in("invoice_id", orNone(invIds)).select("id"));
  await step("tagihan UJI", s.from("rent_invoices").delete().in("id", orNone(invIds)).select("id"));

  // ---- media rows and files: room/tenant refs and uploads by the test accounts ----
  const byRef = (await s.from("media_files").select("id, storage_path, ref_table").in("ref_id", orNone([...roomIds, ...tenIds]))).data ?? [];
  const byUser = (await s.from("media_files").select("id, storage_path, ref_table").in("uploaded_by", orNone(testUsers))).data ?? [];
  const media = [...new Map([...byRef, ...byUser].map((m) => [m.id, m])).values()];
  const privateRefs = new Set(["tenants"]);
  const gal = media.filter((m) => !privateRefs.has(m.ref_table)).map((m) => m.storage_path);
  const med = media.filter((m) => privateRefs.has(m.ref_table)).map((m) => m.storage_path);
  if (gal.length) await s.storage.from("gallery").remove(gal);
  if (med.length) await s.storage.from("media").remove(med);
  await step("media_files UJI", s.from("media_files").delete().in("id", orNone(media.map((m) => m.id))).select("id"));
  for (const id of roomIds) await removeFolder(s, "gallery", `kost/rooms/${id}`);
  for (const id of tenIds) await removeFolder(s, "media", `kost/docs/${id}`);
  for (const u of testUsers) {
    for (const f of ["barber/proofs", "barber/receipts", "kost/proofs", "kost/receipts"]) await removeFolder(s, "media", `${f}/${u}`);
  }
  await removeFolder(s, "gallery", "kost/_probe");

  await step("fasilitas kamar UJI", s.from("room_facilities").delete().in("room_id", orNone(roomIds)).select("room_id"));
  await step("penghuni UJI", s.from("tenants").delete().in("id", orNone(tenIds)).select("id"));
  await step("kamar UJI", s.from("rooms").delete().in("id", orNone(roomIds)).select("id"));

  // ---- expenses and master data ----
  await step("pengeluaran akun uji", s.from("expenses").delete().in("created_by", orNone(testUsers)).select("id"));
  await step("pengeluaran UJI", s.from("expenses").delete().like("description", "UJI %").select("id"));
  await step("tipe kamar UJI", s.from("room_types").delete().like("name", "UJI %").select("id"));
  await step("fasilitas UJI", s.from("facilities").delete().like("name", "UJI %").select("id"));
  await step("metode bayar UJI", s.from("payment_methods").delete().like("name", "UJI %").select("id"));
  await step("kategori pengeluaran UJI", s.from("expense_categories").delete().like("name", "UJI %").select("id"));

  // ---- corrections made by tests (every test reason starts with "UJI") ----
  await step("koreksi UJI", s.from("corrections").delete().like("reason", "UJI%").select("id"));

  // ---- settings changed by a test ----
  if (settings?.length) {
    // Only rows that changed, so a clean run adds no activity-log rows.
    const now = new Map(((await s.from("app_settings").select("key, value")).data ?? []).map((r) => [r.key, JSON.stringify(r.value)]));
    const changed = settings.filter((r) => now.get(r.key) !== JSON.stringify(r.value));
    if (changed.length) {
      const { error } = await s.from("app_settings").upsert(changed, { onConflict: "key" });
      if (error) throw new Error(`cleanup app_settings: ${error.message}`);
      console.log(`cleanup  app_settings dikembalikan: ${changed.map((r) => r.key).join(", ")}`);
    }
  }

  await deactivateTestAccounts(s);
}

// Run directly: node --env-file=.env.test scripts/e2e/cleanup.mjs
if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, "/")}`) {
  await cleanup();
  console.log("cleanup selesai");
}

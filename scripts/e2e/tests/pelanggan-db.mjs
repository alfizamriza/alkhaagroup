// CRM pelanggan (migration 20261214), database level with each role's session (RLS applies):
// phone normalization, consent and opt-out, segments and last-visit days, 14-day reminder gap,
// role access (kasir, admin kost, anon), create_barber_transaction with and without p_customer_id,
// masked phone in activity_logs. All test rows start with "UJI"; cleanup.mjs removes them.
import { BASE, SA, creds, check, db, launchBrowser, anon as anonClient, dialogGone } from "../lib.mjs";

const sdb = await db(SA);
const must = (r, label) => {
  if (r.error) throw new Error(`${label}: ${r.error.message}`);
  return r.data;
};

// ---------- activate the test accounts through the Super Admin UI (same as other tests) ----------
const browser = await launchBrowser();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const sa = await ctx.newPage();
await sa.goto(BASE + "/login");
await sa.fill("#email", SA.email);
await sa.fill("#password", SA.password);
await sa.click("button[type=submit]");
await sa.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 }).catch(() => {});
const card = (text) => sa.locator("article", { hasText: text });
async function setAccounts(button) {
  await sa.goto(BASE + "/pengaturan/akun");
  await sa.waitForLoadState("networkidle");
  for (const k of ["kasir", "kost"]) {
    const b = card(creds[k].email).getByRole("button", { name: button, exact: true });
    if (await b.count()) {
      await b.click();
      await sa.locator("dialog[open] button[type=submit]").click();
      await dialogGone(sa);
    }
  }
}
await setAccounts("Aktifkan");
const kdb = await db(creds.kasir);
const odb = await db(creds.kost);
const adb = anonClient();

try {
  // ---------- phone normalization (trigger) ----------
  const ins = (client, row) => client.from("customers").insert(row).select("id, phone, marketing_consent, consent_at, opt_out_at, created_by").single();
  const n1 = await ins(sdb, { name: "UJI Lama", phone: "0812-9999-0101", marketing_consent: true });
  const n2 = await ins(sdb, { name: "UJI Sekali", phone: "+62 812 9999 0102", marketing_consent: true });
  const n3 = await ins(sdb, { name: "UJI Berhenti", phone: "6281299990103", marketing_consent: true });
  check("nomor 08xx, +62, 62 dinormalkan ke 62…", n1.data?.phone === "6281299990101" && n2.data?.phone === "6281299990102" && n3.data?.phone === "6281299990103", JSON.stringify([n1.error?.message, n2.error?.message, n3.error?.message]));
  const bad = await ins(sdb, { name: "UJI Salah", phone: "12345", marketing_consent: false });
  check("nomor tidak valid ditolak", !!bad.error && bad.error.message.includes("Nomor WhatsApp tidak valid"), bad.error?.message);
  const dup = await ins(sdb, { name: "UJI Kembar", phone: "081299990101", marketing_consent: false });
  check("nomor sama (format lain) ditolak: unik", !!dup.error && dup.error.code === "23505", dup.error?.code);
  check("persetujuan: consent_at diisi database", !!n1.data?.consent_at);

  // ---------- kasir: insert, update, no delete ----------
  const k1 = await ins(kdb, { name: "UJI Setia", phone: "081299990104", marketing_consent: true });
  check("kasir: tambah pelanggan", !k1.error && k1.data?.created_by === kdb.uid, k1.error?.message);
  const k2 = await ins(kdb, { name: "UJI Ultah", phone: "081299990105", marketing_consent: true, birth_date: `1995-${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", month: "2-digit" }).format(new Date())}-10` });
  const k3 = await ins(kdb, { name: "UJI Tanpa Izin", phone: "081299990106", marketing_consent: false });
  const k4 = await ins(kdb, { name: "UJI Baru", phone: "081299990107", marketing_consent: true });
  check("kasir: tambah pelanggan lain (ulang tahun, tanpa izin, baru)", !k2.error && !k3.error && !k4.error, JSON.stringify([k2.error?.message, k3.error?.message, k4.error?.message]));
  const spoof = await kdb.from("customers").insert({ name: "UJI Palsu", phone: "081299990108", created_by: sdb.uid }).select("id");
  check("kasir: tidak bisa mengisi created_by orang lain", !!spoof.error, spoof.error?.message);
  const kdel = await kdb.from("customers").delete().eq("id", n1.data.id).select("id");
  const still = (await sdb.from("customers").select("id").eq("id", n1.data.id)).data;
  check("kasir: tidak bisa menghapus pelanggan", (kdel.data?.length ?? 0) === 0 && still?.length === 1, kdel.error?.message);
  const kupd = await kdb.from("customers").update({ notes: "UJI catatan" }).eq("id", n1.data.id).select("notes").single();
  check("kasir: ubah catatan pelanggan", kupd.data?.notes === "UJI catatan", kupd.error?.message);

  // opt-out by kasir: consent forced off, time set by the database
  const oo = await kdb.from("customers").update({ opt_out_at: "2000-01-01T00:00:00Z" }).eq("id", n3.data.id).select("marketing_consent, opt_out_at").single();
  check("opt-out: persetujuan jadi false, waktu dari database", oo.data?.marketing_consent === false && new Date(oo.data?.opt_out_at).getFullYear() > 2000, JSON.stringify(oo.data ?? oo.error));

  // ---------- admin kost and anon: no access ----------
  const os = await odb.from("customers").select("id").limit(5);
  check("admin kost: tidak bisa membaca pelanggan", (os.data?.length ?? 0) === 0, os.error?.message);
  const oi = await odb.from("customers").insert({ name: "UJI Kost", phone: "081299990109" }).select("id");
  check("admin kost: tidak bisa menambah pelanggan", !!oi.error);
  const ot = await odb.from("message_templates").select("id").limit(5);
  check("admin kost: tidak bisa membaca template", (ot.data?.length ?? 0) === 0);
  const ol = await odb.rpc("customer_list", { p_search: "UJI" });
  const oc = await odb.rpc("customer_segment_counts", {});
  const ov = await odb.rpc("customer_visits", { p_customer_id: n1.data.id });
  check("admin kost: fungsi daftar, hitung segmen, riwayat ditolak", [ol, oc, ov].every((r) => r.error?.code === "42501"), JSON.stringify([ol, oc, ov].map((r) => r.error?.code)));
  const or = await odb.from("customer_reminders").insert({ customer_id: n1.data.id, message_text: "UJI" }).select("id");
  check("admin kost: tidak bisa mencatat pengingat", !!or.error);
  const as = await adb.from("customers").select("id").limit(1);
  const al = await adb.rpc("customer_list", {});
  check("anon: tidak bisa membaca pelanggan atau memanggil fungsi", (!!as.error || (as.data?.length ?? 0) === 0) && !!al.error);

  // ---------- transactions (kasir RPC), then dates moved back by Super Admin ----------
  const svc = must(await sdb.from("services").select("id").eq("name", "TRJ Cut").single(), "svc");
  const pm = must(await sdb.from("payment_methods").select("id").eq("is_active", true).eq("requires_proof", false).is("gateway", null).limit(1).single(), "pm");
  const barberId = must(await sdb.from("barbers").insert({ name: "UJI Pelanggan", commission_type: "persen", commission_value: 40 }).select("id").single(), "barber").id;
  const items = [{ service_id: svc.id, qty: 1 }];
  const trx = async (customerId, name = null) => {
    const r = await kdb.rpc("create_barber_transaction", { p_barber_id: barberId, p_payment_method_id: pm.id, p_customer_name: name, p_items: items, p_customer_id: customerId });
    if (r.error) throw new Error(`trx: ${r.error.message}`);
    return r.data.id;
  };
  const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();
  const backdate = async (id, n) => must(await sdb.from("barber_transactions").update({ trx_at: daysAgo(n) }).eq("id", id).select("id"), "backdate");

  const old = await kdb.rpc("create_barber_transaction", { p_barber_id: barberId, p_payment_method_id: pm.id, p_customer_name: "UJI Tanpa Pelanggan", p_items: items });
  const oldRow = old.data && (await sdb.from("barber_transactions").select("customer_id, customer_name, total").eq("id", old.data.id).single()).data;
  check("transaksi tanpa pelanggan tetap jalan (customer_id kosong)", !old.error && oldRow?.customer_id === null && oldRow?.customer_name === "UJI Tanpa Pelanggan" && Number(oldRow?.total) > 0, old.error?.message);

  const a1 = await trx(n1.data.id);
  const a1Row = (await sdb.from("barber_transactions").select("customer_id, customer_name").eq("id", a1).single()).data;
  check("transaksi dengan pelanggan: customer_id tersimpan, nama terisi dari pelanggan", a1Row?.customer_id === n1.data.id && a1Row?.customer_name === "UJI Lama", JSON.stringify(a1Row));
  const a2 = await trx(n1.data.id, "UJI Nama Lain");
  const a2Row = (await sdb.from("barber_transactions").select("customer_name").eq("id", a2).single()).data;
  check("nama yang diketik kasir tetap dipakai", a2Row?.customer_name === "UJI Nama Lain");
  await backdate(a1, 60);
  await backdate(a2, 40);
  await backdate(await trx(n2.data.id), 50);
  await backdate(await trx(n3.data.id), 50);
  for (let i = 0; i < 5; i++) await backdate(await trx(k1.data.id), 2 + i);
  await trx(k4.data.id);
  const ghost = await kdb.rpc("create_barber_transaction", { p_barber_id: barberId, p_payment_method_id: pm.id, p_customer_name: null, p_items: items, p_customer_id: "00000000-0000-0000-0000-000000000000" });
  check("pelanggan tidak dikenal ditolak", ghost.error?.message?.includes("Pelanggan tidak ditemukan"), ghost.error?.message);
  const kostTrx = await odb.rpc("create_barber_transaction", { p_barber_id: barberId, p_payment_method_id: pm.id, p_customer_name: null, p_items: items, p_customer_id: n1.data.id });
  check("admin kost tidak bisa membuat transaksi", kostTrx.error?.code === "42501", kostTrx.error?.code);

  // ---------- segments and stats (kasir: through the security definer functions) ----------
  const list = async (segment, days, client = kdb) => {
    const r = await client.rpc("customer_list", { p_search: "UJI", p_segment: segment, p_days: days ?? null, p_limit: 200 });
    if (r.error) throw new Error(`customer_list ${segment}: ${r.error.message}`);
    return r.data;
  };
  const names = (rows) => rows.map((r) => r.name).sort();
  const all = await list("semua");
  const byName = Object.fromEntries(all.map((r) => [r.name, r]));
  check("kasir: hari terakhir dan jumlah kunjungan benar (lihat transaksi lama)", byName["UJI Lama"]?.days_since_last_visit === 40 && byName["UJI Lama"]?.visit_count === 2 && byName["UJI Baru"]?.days_since_last_visit === 0 && byName["UJI Ultah"]?.visit_count === 0 && byName["UJI Ultah"]?.days_since_last_visit === null, JSON.stringify(["UJI Lama", "UJI Baru", "UJI Ultah"].map((n) => [byName[n]?.visit_count, byName[n]?.days_since_last_visit])));
  check("statistik: layanan favorit, tukang cukur terakhir, total belanja", byName["UJI Lama"]?.favorite_service === "TRJ Cut" && byName["UJI Lama"]?.last_barber === "UJI Pelanggan" && Number(byName["UJI Lama"]?.total_spent) > 0);
  check("daftar Semua: pelanggan opt-out dan tanpa izin tetap tampil", !!byName["UJI Berhenti"] && !!byName["UJI Tanpa Izin"]);
  const b30 = names(await list("belum_balik", 30));
  check("segmen belum balik 30 hari: Lama dan Sekali; tanpa opt-out", JSON.stringify(b30) === JSON.stringify(["UJI Lama", "UJI Sekali"]), JSON.stringify(b30));
  const b45 = names(await list("belum_balik", 45));
  check("segmen belum balik 45 hari: hanya Sekali (Lama baru 40 hari)", JSON.stringify(b45) === JSON.stringify(["UJI Sekali"]), JSON.stringify(b45));
  const b60 = names(await list("belum_balik", 60));
  check("segmen belum balik 60 hari: kosong", b60.length === 0, JSON.stringify(b60));
  const once = names(await list("sekali", 30));
  check("segmen sekali datang lalu hilang: hanya Sekali (opt-out tidak muncul)", JSON.stringify(once) === JSON.stringify(["UJI Sekali"]), JSON.stringify(once));
  const loyal = names(await list("setia"));
  check("segmen setia (>= 5 kunjungan): Setia", JSON.stringify(loyal) === JSON.stringify(["UJI Setia"]), JSON.stringify(loyal));
  const bday = names(await list("ulang_tahun"));
  check("segmen ulang tahun bulan ini: Ultah", JSON.stringify(bday) === JSON.stringify(["UJI Ultah"]), JSON.stringify(bday));
  const byPhone = await kdb.rpc("customer_list", { p_search: "0812-9999-0102" });
  check("cari dengan nomor 08xx menemukan pelanggan", byPhone.data?.length === 1 && byPhone.data[0].name === "UJI Sekali", JSON.stringify(byPhone.data?.map((r) => r.name) ?? byPhone.error));
  const counts = await kdb.rpc("customer_segment_counts", { p_days: 30 });
  check("hitung segmen untuk kasir (angka >= data UJI)", !counts.error && counts.data.belum_balik >= 2 && counts.data.setia >= 1 && counts.data.days === 30, JSON.stringify(counts.error ?? counts.data));
  const visits = await kdb.rpc("customer_visits", { p_customer_id: n1.data.id });
  check("riwayat kunjungan untuk kasir: 2 kunjungan, tanpa kolom komisi", visits.data?.length === 2 && visits.data[0].services === "TRJ Cut" && !("commission_amount" in (visits.data[0] ?? {})), JSON.stringify(visits.error ?? visits.data?.[0]));
  const statsDirect = await kdb.from("v_customer_stats").select("customer_id, visit_count").eq("customer_id", n1.data.id).single();
  check("v_customer_stats security_invoker: kasir hanya melihat transaksi hari ini (RLS transaksi tidak berubah)", statsDirect.data?.visit_count === 0, JSON.stringify(statsDirect.data ?? statsDirect.error));

  // ---------- reminders ----------
  const remind = (client, customerId) => client.from("customer_reminders").insert({ customer_id: customerId, message_text: "UJI pesan pengingat" }).select("id, sent_by, channel").single();
  const r1 = await remind(kdb, n1.data.id);
  check("kasir: catat pengingat (sent_by = kasir, channel wa)", !r1.error && r1.data?.sent_by === kdb.uid && r1.data?.channel === "wa", r1.error?.message);
  const r2 = await remind(kdb, n1.data.id);
  check("jeda 14 hari: pengingat kedua ditolak", r2.error?.message?.includes("Jeda minimal 14 hari"), r2.error?.message);
  const r2sa = await remind(sdb, n1.data.id);
  check("jeda 14 hari berlaku juga untuk Super Admin", r2sa.error?.message?.includes("Jeda minimal 14 hari"), r2sa.error?.message);
  const r3 = await remind(kdb, n3.data.id);
  check("pengingat ke pelanggan opt-out ditolak", r3.error?.message?.includes("tidak bersedia"), r3.error?.message);
  const r4 = await remind(kdb, k3.data.id);
  check("pengingat ke pelanggan tanpa persetujuan ditolak", r4.error?.message?.includes("tidak bersedia"), r4.error?.message);
  const r5 = await kdb.from("customer_reminders").insert({ customer_id: n2.data.id, message_text: "UJI", sent_by: sdb.uid }).select("id");
  check("kasir: tidak bisa mencatat atas nama orang lain", !!r5.error);
  const rdel = await kdb.from("customer_reminders").delete().eq("id", r1.data.id).select("id");
  check("kasir: tidak bisa menghapus pengingat", (rdel.data?.length ?? 0) === 0);
  const afterRemind = (await list("semua")).find((r) => r.name === "UJI Lama");
  check("daftar memuat waktu pengingat terakhir", !!afterRemind?.last_reminder_at);
  // consent again after opt-out
  const back = await kdb.from("customers").update({ marketing_consent: true, opt_out_at: null }).eq("id", n3.data.id).select("marketing_consent, opt_out_at, consent_at").single();
  check("setuju lagi setelah opt-out: opt-out dikosongkan, consent_at baru", back.data?.marketing_consent === true && back.data?.opt_out_at === null && new Date(back.data?.consent_at) > new Date(n3.data.consent_at), JSON.stringify(back.data ?? back.error));

  // ---------- templates ----------
  const kt = await kdb.from("message_templates").select("id, kind").eq("is_active", true);
  check("kasir: membaca template (3 template awal)", (kt.data?.length ?? 0) >= 3 && ["winback", "loyal", "birthday"].every((k) => kt.data.some((t) => t.kind === k)));
  const kti = await kdb.from("message_templates").insert({ name: "UJI Template", kind: "winback", body: "UJI {nama}" }).select("id");
  check("kasir: tidak bisa menambah template", !!kti.error);
  const sti = await sdb.from("message_templates").insert({ name: "UJI Template", kind: "winback", body: "UJI {nama}" }).select("id").single();
  check("Super Admin: menambah template", !sti.error, sti.error?.message);

  // ---------- privacy: masked phone in activity_logs ----------
  const logs = (await sdb.from("activity_logs").select("new_data").eq("table_name", "customers").eq("record_id", n1.data.id)).data ?? [];
  const phones = logs.map((l) => l.new_data?.phone).filter(Boolean);
  check("log aktivitas: nomor HP disamarkan", phones.length > 0 && phones.every((p) => p.includes("*") && p !== "6281299990101"), JSON.stringify(phones));

  // ---------- privacy: booking phone masked in activity_logs (migration 20261216) ----------
  const cfg = must(await anonClient().rpc("booking_config"), "cfg");
  const tomorrow = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(Date.now() + 86400000));
  const bookingId = must(await sdb.rpc("create_booking", { p_name: "UJI Log Booking", p_phone: "081299990109", p_service: svc.id, p_barber: barberId, p_date: tomorrow, p_time: cfg.open_time, p_notes: null }), "booking");
  const bLog = (await sdb.from("activity_logs").select("new_data").eq("table_name", "bookings").eq("record_id", bookingId)).data ?? [];
  const bPhone = bLog[0]?.new_data?.customer_phone ?? "";
  check("log aktivitas booking baru: nomor HP disamarkan", bLog.length > 0 && bPhone.includes("*") && !bPhone.includes("81299990109"), bPhone);
  const bookingStored = (await sdb.from("bookings").select("customer_phone").eq("id", bookingId).single()).data;
  check("tabel bookings tetap menyimpan nomor lengkap", bookingStored?.customer_phone?.replace(/\D/g, "").endsWith("81299990109"));
  const oldLogs = (await sdb.from("activity_logs").select("old_data, new_data").eq("table_name", "bookings").limit(1000)).data ?? [];
  const plain = oldLogs.flatMap((l) => [l.old_data?.customer_phone, l.new_data?.customer_phone]).filter((v) => typeof v === "string" && !v.includes("*"));
  check("semua log booking lama juga tersamarkan", plain.length === 0, `${plain.length} baris belum tersamarkan`);

  // ---------- Super Admin deletes (kasir cannot): reminders go with the customer ----------
  const sdel = await sdb.from("customers").delete().eq("id", k4.data.id).select("id");
  const k4trx = (await sdb.from("barber_transactions").select("customer_id, customer_name").eq("barber_id", barberId).eq("customer_name", "UJI Baru")).data;
  check("Super Admin: hapus pelanggan, transaksinya tetap (customer_id kosong)", sdel.data?.length === 1 && k4trx?.length === 1 && k4trx[0].customer_id === null, JSON.stringify(k4trx));
} finally {
  await setAccounts("Nonaktifkan");
  for (const k of ["kasir", "kost"]) check(`akun uji ${k} dinonaktifkan lagi`, (await card(creds[k].email).textContent()).includes("Aktifkan"));
  await browser.close();
}

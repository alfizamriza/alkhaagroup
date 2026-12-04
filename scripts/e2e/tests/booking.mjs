// Tahap 6: public booking page (/booking, no login), migration 20261211 (capacity per slot,
// IP limit, create_booking closed to anon). Needs Cloudflare Turnstile TEST keys on the app server:
// run-all.mjs injects them when it starts "next start" itself (see README).
import { BASE, SA, creds, check, pathOf, db, launchBrowser, anon as anonClient, jkt } from "../lib.mjs";

const sdb = await db(SA);
const anon = anonClient();
const today = jkt();
const day = jkt(new Date(Date.now() + 86400000)); // tomorrow: every slot is in the future
const code = (r) => r.error?.code ?? "OK";
const must = (r, label) => {
  if (r.error) throw new Error(`${label}: ${r.error.message}`);
  return r.data;
};

// ---------- setup ----------
const cfg = must(await anon.rpc("booking_config"), "booking_config");
const toMin = (s) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const open = toMin(cfg.open_time), close = toMin(cfg.close_time), step = cfg.slot_minutes;
const T = Array.from({ length: Math.floor((close - open) / step) }, (_, i) => hm(open + i * step));
if (T.length < 14) throw new Error(`uji butuh minimal 14 slot per hari, jam buka sekarang hanya ${T.length} slot`);

const svc = Object.fromEntries(must(await sdb.from("services").select("id, name").eq("is_active", true), "svc").map((s) => [s.name, s.id]));
const barberId = must(await sdb.from("barbers").insert({ name: "UJI Publik", commission_type: "persen", commission_value: 40 }).select("id").single(), "barber").id;
let phoneN = 0;
const phone = () => `0812777${String(100 + phoneN++).padStart(5, "0")}`;
const book = (time, barber = null, extra = {}) =>
  sdb.rpc("create_booking", { p_name: "UJI Publik Setup", p_phone: phone(), p_service: svc["TRJ Cut"], p_barber: barber, p_date: day, p_time: time, p_notes: null, ...extra });
must(await book(T[0], barberId), "pre-book T0");

// ---------- anon: only the public RPCs and views ----------
let r = await anon.rpc("create_booking", { p_name: "UJI Publik Anon", p_phone: phone(), p_service: svc["TRJ Cut"], p_barber: null, p_date: day, p_time: T[3], p_notes: null });
check("anon: create_booking langsung ditolak (42501)", code(r) === "42501", `${code(r)} ${r.error?.message}`);
r = await anon.rpc("create_booking", { p_name: "UJI Publik Anon", p_phone: phone(), p_service: svc["TRJ Cut"], p_barber: null, p_date: day, p_time: T[3], p_notes: null, p_ip_hash: "a".repeat(64) });
check("anon: create_booking dengan hash IP palsu juga ditolak", !!r.error, code(r));
r = await anon.from("bookings").insert({ customer_name: "UJI Publik Anon", customer_phone: phone(), service_id: svc["TRJ Cut"], booking_date: day, booking_time: T[3] }).select("id");
check("anon: insert langsung ke bookings ditolak", !!r.error || (r.data ?? []).length === 0, code(r));
r = await anon.from("bookings").select("id").limit(5);
check("anon: tidak bisa membaca bookings", !!r.error || r.data.length === 0, String(r.data?.length));
r = await anon.from("booking_attempts").select("*").limit(1);
check("anon: tidak bisa membaca booking_attempts", !!r.error, code(r));
r = await sdb.from("booking_attempts").select("*").limit(1);
check("Super Admin juga tidak bisa membaca booking_attempts (hanya fungsi)", !!r.error, code(r));
r = await anon.rpc("booked_slots", { p_date: day, p_barber: barberId });
check("anon: booked_slots untuk UJI Publik memuat jam yang sudah dibooking", !r.error && r.data.map((t) => t.slice(0, 5)).includes(T[0]), JSON.stringify(r.data));
r = await anon.rpc("booked_slots", { p_date: day });
check("anon: booked_slots tanpa tukang cukur tidak memuat jam yang masih ada kapasitas", !r.error && !r.data.map((t) => t.slice(0, 5)).includes(T[0]), JSON.stringify(r.data));
for (const v of ["public_services", "public_barbers", "public_service_categories"]) {
  r = await anon.from(v).select("*").limit(1);
  check(`anon: view ${v} terbaca`, !r.error && r.data.length === 1, r.error?.message);
}

// ---------- capacity = active barbers ----------
const cap = (await sdb.from("barbers").select("id", { count: "exact", head: true }).eq("is_active", true)).count;
const takenAt = async (t) => (await sdb.from("bookings").select("id", { count: "exact", head: true }).eq("booking_date", day).eq("booking_time", t).in("status", ["menunggu", "dikonfirmasi"])).count;
const CAP_T = T[5];
for (let i = await takenAt(CAP_T); i < cap; i++) must(await book(CAP_T), `isi kapasitas ${i}`);
r = await book(CAP_T);
check(`kapasitas: jam penuh setelah ${cap} booking (jumlah tukang cukur aktif)`, !!r.error && r.error.message.includes("sudah penuh"), r.error?.message);
r = await anon.rpc("booked_slots", { p_date: day });
check("kapasitas: booked_slots (Siapa saja) memuat jam penuh", r.data.map((t) => t.slice(0, 5)).includes(CAP_T));
r = await book(T[0], barberId);
check("bentrok: tukang cukur yang sama di jam yang sama ditolak", !!r.error && r.error.message.includes("sudah dibooking"), r.error?.message);
r = await book(hm(open + Math.floor(step / 2)));
check("jam di luar grid slot ditolak", !!r.error && r.error.message.includes("jadwal slot"), r.error?.message);

// ---------- IP limit: 5 per hour per hash ----------
const fakeHash = "b".repeat(64);
let ipOk = 0;
for (let i = 0; i < 5; i++) if (!(await book(T[7 + i], null, { p_ip_hash: fakeHash })).error) ipOk++;
r = await book(T[12], null, { p_ip_hash: fakeHash });
check("batas IP: 5 booking per jam diterima, ke-6 ditolak", ipOk === 5 && !!r.error && r.error.message.includes("Terlalu banyak booking"), `${ipOk} ${r.error?.message}`);
r = await book(T[12], null, { p_ip_hash: "c".repeat(64) });
check("batas IP: perangkat lain tetap bisa", !r.error, r.error?.message);

// ---------- browser: customer without login ----------
const browser = await launchBrowser();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const pg = await ctx.newPage();
// Not "networkidle": the Turnstile widget keeps connections open.
await pg.goto(BASE + "/booking");
await pg.waitForSelector("input[name=service_id]");
check("halaman /booking terbuka tanpa login", pathOf(pg) === "/booking" && (await pg.getByRole("heading", { name: "Booking TRJ Barbershop" }).count()) === 1, pathOf(pg));
check("HP 390px: tanpa scroll horizontal", (await pg.evaluate(() => document.documentElement.scrollWidth)) <= 390);
const main = async () => (await pg.textContent("main")) ?? "";
check("layanan dan harga tampil", (await main()).includes("TRJ Cut") && (await main()).includes("Rp "));
check("tukang cukur tampil, termasuk Siapa saja", (await main()).includes("UJI Publik") && (await main()).includes("Siapa saja"));
check("tombol kirim nonaktif sebelum memilih", await pg.getByRole("button", { name: "Kirim booking" }).isDisabled());

const pick = (name) => pg.getByLabel(name, { exact: true }).check({ force: true });
await pg.locator(`input[name=service_id][value="${svc["TRJ Cut"]}"]`).check({ force: true });
await pg.locator(`input[name=barber_id][value="${barberId}"]`).check({ force: true });
const dayLabel = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
await pick(dayLabel);
await pg.waitForSelector(`input[name=booking_time][value="${T[1]}"]`);
check("jam yang sudah dibooking untuk UJI Publik tampil Penuh dan nonaktif", await pg.locator(`input[name=booking_time][value="${T[0]}"]`).isDisabled() && (await main()).includes("Penuh"));
await pick(T[1]);
await pg.fill("#customer_name", "UJI Publik Pelanggan");
await pg.fill("#customer_phone", "123");
const tokenReady = () => pg.waitForFunction(() => (document.querySelector("input[name='cf-turnstile-response']")?.value ?? "").length > 0, null, { timeout: 30000 });
await tokenReady();
const send = async () => {
  await pg.getByRole("button", { name: "Kirim booking" }).click();
  await pg.waitForFunction(() => !document.body.textContent.includes("Mengirim…"), null, { timeout: 20000 });
  await pg.waitForTimeout(500);
};
await send();
check("validasi: nomor WhatsApp salah ditolak dengan pesan Indonesia", (await main()).includes("Nomor WhatsApp tidak valid"));

// token missing at the server
await pg.fill("#customer_phone", "0812 7770 0001");
await tokenReady();
await pg.evaluate(() => document.querySelector("input[name='cf-turnstile-response']").remove());
await send();
check("Turnstile: tanpa token ditolak di server", (await main()).includes("Verifikasi keamanan gagal"));

// slot taken by someone else meanwhile
await pg.reload();
await pg.waitForSelector("input[name=service_id]");
await pg.locator(`input[name=service_id][value="${svc["TRJ Cut"]}"]`).check({ force: true });
await pg.locator(`input[name=barber_id][value="${barberId}"]`).check({ force: true });
await pick(dayLabel);
await pg.waitForSelector(`input[name=booking_time][value="${T[2]}"]`);
await pick(T[2]);
await pg.fill("#customer_name", "UJI Publik Pelanggan");
await pg.fill("#customer_phone", "0812 7770 0001");
await pg.fill("#notes", "UJI catatan publik");
await tokenReady();
must(await book(T[2], barberId), "rebut T2");
await send();
check("jam direbut orang lain: pesan ramah", (await main()).includes("baru saja dibooking orang lain"));
await pg.waitForFunction((t) => document.querySelector(`input[name=booking_time][value="${t}"]`)?.disabled === true, T[2], { timeout: 10000 });
check("jam direbut: daftar jam dimuat ulang, jam itu Penuh", true);

// success
await pick(T[1]);
await tokenReady();
await send();
check("sukses: layar Booking terkirim dengan ringkasan", (await main()).includes("Booking terkirim") && (await main()).includes("UJI Publik") && (await main()).includes(`${T[1].replace(":", ".")} WIB`), (await main()).slice(0, 300));
const made = (await sdb.from("bookings").select("customer_phone, status, barber_id, notes, booking_time").eq("customer_name", "UJI Publik Pelanggan")).data;
check("sukses: tepat 1 booking tersimpan (menunggu, nomor dinormalisasi, catatan)", made.length === 1 && made[0].status === "menunggu" && made[0].customer_phone === "081277700001" && made[0].barber_id === barberId && made[0].notes === "UJI catatan publik" && made[0].booking_time.startsWith(T[1]), JSON.stringify(made));

// ---------- kasir sees the booking ----------
const sa = await (await browser.newContext({ viewport: { width: 1280, height: 1000 } })).newPage();
async function login(p, c) {
  await p.goto(BASE + "/login");
  await p.fill("#email", c.email); await p.fill("#password", c.password);
  await p.click("button[type=submit]"); await p.waitForLoadState("networkidle");
}
async function submitDialog(p) {
  await p.locator("dialog[open] button[type=submit]").click();
  await p.waitForFunction(() => { const b = document.querySelector("dialog[open] button[type=submit]"); return !b || !/…/.test(b.textContent); }, null, { timeout: 20000 });
  await p.waitForLoadState("networkidle"); await p.waitForTimeout(700);
}
await login(sa, SA);
await sa.goto(BASE + "/pengaturan/akun"); await sa.waitForLoadState("networkidle");
const accCard = (email) => sa.locator("article", { hasText: email });
const act = accCard(creds.kasir.email).getByRole("button", { name: "Aktifkan", exact: true });
if (await act.count()) { await act.click(); await submitDialog(sa); }
const ks = await (await browser.newContext({ viewport: { width: 1024, height: 1366 } })).newPage();
await login(ks, creds.kasir);
await ks.goto(`${BASE}/barber/booking?tanggal=${day}`); await ks.waitForLoadState("networkidle");
const kText = (await ks.textContent("main")) ?? "";
check("kasir: booking dari halaman publik muncul di daftar booking", kText.includes("UJI Publik Pelanggan") && kText.includes("UJI catatan publik"), kText.slice(0, 200));

// logged-in staff can still open /booking (public page)
await ks.goto(BASE + "/booking"); await ks.waitForSelector("input[name=service_id]");
check("staf yang login tetap bisa membuka /booking", pathOf(ks) === "/booking");

await sa.goto(BASE + "/pengaturan/akun"); await sa.waitForLoadState("networkidle");
await accCard(creds.kasir.email).getByRole("button", { name: "Nonaktifkan", exact: true }).click(); await submitDialog(sa);
check("akun uji kasir dinonaktifkan lagi", (await accCard(creds.kasir.email).textContent()).includes("Aktifkan"));
await browser.close();
console.log(`info  tanggal uji ${day}, hari ini ${today}`);

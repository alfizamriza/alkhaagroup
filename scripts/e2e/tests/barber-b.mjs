import { BASE, SA, creds, check, pathOf, db, launchBrowser, anon as anonClient, dialogGone } from "../lib.mjs";

const sdb = await db(SA);
const anon = anonClient();
const jkt = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
const today = jkt(), daysAgo = (n) => jkt(new Date(Date.now() - n * 86400000));
const denied = (r) => !!r.error || (Array.isArray(r.data) && r.data.length === 0);

// ---------- setup ----------
const svc = Object.fromEntries((await sdb.from("services").select("id, name").eq("is_active", true)).data.map((s) => [s.name, s.id]));
const pm = Object.fromEntries((await sdb.from("payment_methods").select("id, name")).data.map((p) => [p.name, p.id]));
const ecat = (await sdb.from("expense_categories").select("id, business, name")).data;
const barberCat = ecat.find((c) => c.business === "barber" && c.name === "Belanja Bahan").id;
const kostCat = ecat.find((c) => c.business === "kost").id;
const barberId = (await sdb.from("barbers").insert({ name: "UJI Barber", commission_type: "persen", commission_value: 40 }).select("id").single()).data.id;

const BK = {};
// Six consecutive future slots: today if enough remain before closing time, otherwise tomorrow.
const cfg = (await anon.rpc("booking_config")).data;
const toMin = (s) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const nowMin = toMin(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date()));
const step = cfg.slot_minutes, open = toMin(cfg.open_time), close = toMin(cfg.close_time);
let first = open;
while (first <= nowMin + 10) first += step;
const fitsToday = first + 6 * step <= close;
if (!fitsToday) first = open;
const bookingDate = fitsToday ? today : jkt(new Date(Date.now() + 86400000));
const slots = Object.fromEntries(["A", "B", "C", "D", "E", "F"].map((k, i) => [k, hm(first + i * step)]));
console.log(`info  booking uji: ${bookingDate} ${slots.A}–${slots.F}`);
for (const [k, time] of Object.entries(slots)) {
  // anon cannot call create_booking since migration 20261211 (public page goes through a Server Action).
  const r = await sdb.rpc("create_booking", {
    p_name: `UJI Booking ${k}`, p_phone: `08120000${["A","B","C","D","E","F"].indexOf(k)}11`, p_service: svc["TRJ Cut"],
    p_barber: k === "E" ? null : barberId, p_date: bookingDate, p_time: time, p_notes: k === "A" ? "UJI catatan rapikan samping" : null,
  });
  if (r.error) throw new Error(`create_booking ${k}: ${r.error.message}`);
  BK[k] = r.data;
}
check("setup: 6 booking dibuat lewat RPC create_booking (Super Admin)", Object.keys(BK).length === 6);
const bk = async (k) => (await sdb.from("bookings").select("status, transaction_id").eq("id", BK[k]).single()).data;

const browser = await launchBrowser();
async function login(c, viewport = { width: 1280, height: 1000 }) {
  const ctx = await browser.newContext({ viewport });
  const p = await ctx.newPage();
  await p.goto(BASE + "/login");
  await p.fill("#email", c.email); await p.fill("#password", c.password);
  await p.click("button[type=submit]"); await p.waitForLoadState("networkidle");
  return p;
}
async function go(p, path) { await p.goto(BASE + path); await p.waitForLoadState("networkidle"); return pathOf(p); }
async function submit(p) {
  await p.locator("dialog[open] button[type=submit]").click();
  await p.waitForFunction(() => { const b = document.querySelector("dialog[open] button[type=submit]"); return !b || !/…/.test(b.textContent); }, null, { timeout: 15000 });
  await p.waitForLoadState("networkidle"); await p.waitForTimeout(500);
}
const card = (p, text) => p.locator("article", { hasText: text });
const bcard = (p, k) => p.locator("main li", { hasText: `UJI Booking ${k}` });
const sa = await login(SA);

await go(sa, "/pengaturan/akun");
for (const k of ["kasir", "kost"]) {
  const b = card(sa, creds[k].email).getByRole("button", { name: "Aktifkan", exact: true });
  if (await b.count()) { await b.click(); await submit(sa); }
}

// ---------- kasir: tabs + booking list ----------
const ks = await login(creds.kasir, { width: 1024, height: 1366 });
const kdb = await db(creds.kasir);
const tabs = await ks.getByRole("navigation", { name: "Menu barber" }).textContent();
check("kasir: tab Kasir, Booking, Pengeluaran, Galeri (tanpa Semua Transaksi)", ["Kasir", "Booking", "Pengeluaran", "Galeri"].every((t) => tabs.includes(t)) && !tabs.includes("Semua Transaksi"), tabs);
await go(ks, `/barber/booking?tanggal=${bookingDate}`);
check("booking: 6 booking UJI tampil di tanggalnya", (await ks.locator("main li", { hasText: "UJI Booking" }).count()) === 6);
const a = bcard(ks, "A");
const aText = await a.textContent();
check("booking: kartu berisi layanan, tukang cukur, jam, catatan", ["TRJ Cut", "UJI Barber", slots.A, "UJI catatan rapikan samping"].every((t) => aText.includes(t)), aText.slice(0, 160));
check("booking: tautan WhatsApp wa.me/62…", (await a.locator("a[href^='https://wa.me/']").getAttribute("href")) === "https://wa.me/62812000001" + "1", await a.locator("a[href^='https://wa.me/']").getAttribute("href"));
check("booking: tanpa tukang cukur tampil 'Bebas'", (await bcard(ks, "E").textContent()).includes("Bebas"));
await ks.getByRole("button", { name: /^Menunggu/ }).click();
check("booking: filter Menunggu", (await ks.locator("main li", { hasText: "UJI Booking" }).count()) === 6);
await ks.getByRole("button", { name: /^Semua/ }).click();

const act = async (k, label) => { await bcard(ks, k).getByRole("button", { name: label, exact: true }).click(); await submit(ks); };
await act("A", "Konfirmasi");
check("A: Konfirmasi → dikonfirmasi", (await bk("A")).status === "dikonfirmasi" && (await bcard(ks, "A").textContent()).includes("Dikonfirmasi"));
await act("B", "Tolak");
check("B: Tolak → ditolak, tanpa tombol lanjutan", (await bk("B")).status === "ditolak" && (await bcard(ks, "B").getByRole("button").count()) === 0 && (await bcard(ks, "B").getByRole("link", { name: "Jadikan transaksi" }).count()) === 0);
await act("C", "Batal");
check("C: Batal → batal", (await bk("C")).status === "batal");
await act("D", "Konfirmasi"); await act("D", "Selesai");
check("D: Konfirmasi lalu Selesai (tanpa transaksi), tombol Jadikan transaksi tetap ada", (await bk("D")).status === "selesai" && (await bcard(ks, "D").getByRole("link", { name: "Jadikan transaksi" }).count()) === 1);

// ---------- booking -> transaction ----------
const cart = ks.locator("#keranjang");
async function saveTrx() {
  await cart.getByRole("button", { name: "Simpan Transaksi" }).click();
  await ks.waitForFunction(() => !document.querySelector("#keranjang")?.textContent.includes("Menyimpan…"), null, { timeout: 20000 });
  await ks.waitForLoadState("networkidle"); await ks.waitForTimeout(800);
  return (await cart.locator("[role=status], [role=alert]").first().textContent().catch(() => "")) ?? "";
}
await Promise.all([ks.waitForURL(/\/barber\/kasir\?booking=/), bcard(ks, "A").getByRole("link", { name: "Jadikan transaksi" }).click()]);
await ks.waitForLoadState("networkidle");
check("A→kasir: banner Dari booking", (await ks.getByRole("status").filter({ hasText: "Dari booking" }).count()) === 1);
check("A→kasir: tukang cukur terisi", (await ks.getByRole("radio", { name: "UJI Barber" }).getAttribute("aria-checked")) === "true");
check("A→kasir: layanan TRJ Cut di keranjang, nama pelanggan terisi", (await cart.textContent()).includes("TRJ Cut") && (await cart.getByLabel("Nama pelanggan (opsional)").inputValue()) === "UJI Booking A");
await cart.getByRole("button", { name: "Tunai", exact: true }).click();
let msg = await saveTrx();
let A = await bk("A");
const trxA = A.transaction_id ? (await sdb.from("barber_transactions").select("id, booking_id, total, customer_name").eq("id", A.transaction_id).single()).data : null;
check("A: tersimpan, pesan 'Booking ditandai selesai'", msg.includes("Booking ditandai selesai"), msg);
check("A: booking selesai + transaction_id terisi + trx.booking_id = A", A.status === "selesai" && trxA?.booking_id === BK.A && Number(trxA.total) === 60000, JSON.stringify({ A, trxA }));
check("A: URL kembali ke /barber/kasir tanpa booking", pathOf(ks) === "/barber/kasir" && !ks.url().includes("booking="));

await go(ks, `/barber/kasir?booking=${BK.A}`);
check("A lagi: kasir menolak booking yang sudah jadi transaksi", (await ks.textContent("main")).includes("Booking ini sudah dijadikan transaksi"));
await go(ks, `/barber/kasir?booking=${BK.C}`);
check("C (batal): kasir menolak", (await ks.textContent("main")).includes("ditolak atau dibatalkan tidak bisa"));

await go(ks, `/barber/kasir?booking=${BK.D}`);
await cart.getByRole("button", { name: "Tunai", exact: true }).click();
await saveTrx();
check("D (selesai tanpa trx) → transaksi tertaut", !!(await bk("D")).transaction_id);

await go(ks, `/barber/kasir?booking=${BK.E}`);
check("E (menunggu, tanpa tukang cukur): banner minta pilih tukang cukur, Simpan nonaktif", (await ks.textContent("main")).includes("pilih tukang cukur") && await cart.getByRole("button", { name: "Simpan Transaksi" }).isDisabled());
await ks.getByRole("radio", { name: "UJI Barber" }).click();
await cart.getByRole("button", { name: "Tunai", exact: true }).click();
await saveTrx();
const E = await bk("E");
check("E: menunggu langsung jadi transaksi → selesai", E.status === "selesai" && !!E.transaction_id);

await go(ks, `/barber/booking?tanggal=${bookingDate}`);
check("booking: A tampil 'sudah jadi transaksi'", (await bcard(ks, "A").textContent()).includes("sudah jadi transaksi"));

// ---------- RLS / RPC manual as kasir ----------
let r = await kdb.from("bookings").update({ customer_name: "HACK" }).eq("id", BK.F).select();
check("RLS: kasir tidak bisa ubah kolom booking (nama)", denied(r));
r = await kdb.from("bookings").update({ status: "selesai" }).eq("id", BK.F).select();
check("RLS: kasir tidak bisa ubah status langsung", denied(r));
r = await kdb.from("bookings").update({ booking_date: daysAgo(1), barber_id: null }).eq("id", BK.F).select();
check("RLS: kasir tidak bisa ubah tanggal/tukang cukur booking", denied(r));
check("RLS: booking F utuh", (await sdb.from("bookings").select("customer_name, status").eq("id", BK.F).single()).data.customer_name === "UJI Booking F");
r = await kdb.rpc("set_booking_status", { p_booking_id: BK.B, p_status: "dikonfirmasi" });
check("RPC: ditolak → dikonfirmasi ditolak", r.error?.message === "Status booking tidak bisa diubah dari ditolak ke dikonfirmasi", r.error?.message);
r = await kdb.rpc("set_booking_status", { p_booking_id: BK.F, p_status: "selesai" });
check("RPC: menunggu → selesai ditolak", r.error?.message?.includes("tidak bisa diubah dari menunggu ke selesai"), r.error?.message);
r = await kdb.rpc("set_booking_status", { p_booking_id: BK.A, p_status: "batal" });
check("RPC: selesai → batal ditolak", !!r.error, r.error?.message);
r = await kdb.rpc("link_booking_transaction", { p_booking_id: BK.F, p_transaction_id: A.transaction_id });
check("RPC: link_booking_transaction langsung ditolak", r.error?.message === "Transaksi tidak valid untuk booking ini", r.error?.message);
const countTrx = async () => (await sdb.from("barber_transactions").select("*", { count: "exact", head: true }).eq("barber_id", barberId)).count;
const before = await countTrx();
r = await kdb.rpc("create_barber_transaction", { p_barber_id: barberId, p_payment_method_id: pm["Tunai"], p_customer_name: "", p_items: [{ service_id: svc["TRJ Cut"], qty: 1 }], p_proof_path: "", p_booking_id: BK.A });
check("RPC: booking yang sudah tertaut ditolak, transaksi dibatalkan seluruhnya", r.error?.message === "Booking sudah dijadikan transaksi" && (await countTrx()) === before, r.error?.message);
r = await kdb.rpc("create_barber_transaction", { p_barber_id: barberId, p_payment_method_id: pm["Tunai"], p_customer_name: "", p_items: [{ service_id: svc["TRJ Cut"], qty: 1 }], p_proof_path: "", p_booking_id: BK.C });
check("RPC: booking batal tidak bisa jadi transaksi", r.error?.message?.includes("ditolak atau dibatalkan") && (await countTrx()) === before, r.error?.message);
r = await kdb.from("barber_transactions").update({ booking_id: BK.F }).eq("id", A.transaction_id).select();
check("RLS: kasir tidak bisa ubah booking_id transaksi", denied(r));

// ---------- expenses (kasir UI) ----------
await go(ks, "/barber/pengeluaran");
check("pengeluaran: halaman kosong", (await ks.textContent("main")).includes("Belum ada pengeluaran bulan ini"));
await ks.getByRole("button", { name: /^Catat Pengeluaran/ }).click();
await submit(ks);
let dtext = await ks.locator("dialog[open]").textContent();
check("pengeluaran: kategori dan jumlah wajib", dtext.includes("Pilih kategori") && dtext.includes("Jumlah wajib diisi") || dtext.includes("Jumlah harus"), dtext.slice(0, 200));
await ks.selectOption("#e-category_id", barberCat); await ks.fill("#e-amount", "45000");
await ks.fill("#e-expense_date", daysAgo(8)); await ks.fill("#e-description", "UJI pomade");
await submit(ks);
check("pengeluaran: tanggal 8 hari lalu ditolak untuk kasir", (await ks.locator("dialog[open]").textContent()).includes("7 hari ke belakang"));
check("pengeluaran: isian tetap setelah error", (await ks.inputValue("#e-description")) === "UJI pomade");
await ks.fill("#e-expense_date", today);
const png = await ks.evaluate(() => { const c = document.createElement("canvas"); c.width = 800; c.height = 1000; const g = c.getContext("2d"); g.fillStyle = "#fffbe6"; g.fillRect(0, 0, 800, 1000); g.fillStyle = "#111"; g.font = "bold 80px sans-serif"; g.fillText("UJI NOTA", 200, 500); return c.toDataURL("image/png"); });
const buf = Buffer.from(png.split(",")[1], "base64");
await ks.setInputFiles("dialog[open] input[aria-label='Foto nota']", { name: "nota.png", mimeType: "image/png", buffer: buf });
await ks.locator("dialog[open]").getByText("Nota siap").waitFor({ timeout: 20000 }).catch(() => {});
await submit(ks);
const exp = (await sdb.from("expenses").select("id, business, amount, receipt_path, created_by, expense_date").eq("description", "UJI pomade").maybeSingle()).data;
check("pengeluaran: tersimpan (barber, 45.000, hari ini, kasir)", exp?.business === "barber" && Number(exp.amount) === 45000 && exp.expense_date === today && exp.created_by === kdb.uid, JSON.stringify(exp));
check("pengeluaran: nota di barber/receipts/{kasir}/", new RegExp(`^barber/receipts/${kdb.uid}/[0-9a-f-]{36}\\.webp$`).test(exp?.receipt_path ?? ""), exp?.receipt_path);
const mainExp = await ks.textContent("main");
check("pengeluaran: daftar + total Rp 45.000 + oleh 'Anda'", mainExp.includes("UJI pomade") && mainExp.includes("Rp 45.000") && mainExp.includes("Anda"));
const notaHref = await ks.getByRole("link", { name: "Lihat nota" }).first().getAttribute("href");
const notaRes = await fetch(notaHref);
check("pengeluaran: nota dibuka lewat signed URL", notaRes.ok && notaRes.headers.get("content-type") === "image/webp", String(notaRes.status));
check("pengeluaran: tanpa tombol ubah/hapus", (await ks.locator("main li").getByRole("button").count()) === 0);

const ins = (row) => kdb.from("expenses").insert({ business: "barber", category_id: barberCat, amount: 1000, expense_date: today, description: "UJI rls", ...row }).select();
check("RLS: kasir tidak bisa pakai kategori kost", denied(await ins({ category_id: kostCat })));
check("RLS: kasir tidak bisa tanpa kategori", denied(await ins({ category_id: null })));
check("RLS: kasir tidak bisa catat usaha kost", denied(await ins({ business: "kost", category_id: kostCat })));
check("RLS: kasir tidak bisa tanggal masa depan", denied(await ins({ expense_date: jkt(new Date(Date.now() + 86400000)) })));
check("RLS: kasir tidak bisa tanggal 8 hari lalu", denied(await ins({ expense_date: daysAgo(8) })));
check("RLS: kasir tidak bisa nota di folder orang lain", denied(await ins({ receipt_path: `barber/receipts/${sdb.uid}/x.webp` })));
check("RLS: kasir tidak bisa nota menunjuk file kost", denied(await ins({ receipt_path: "kost/tenants/ktp.webp" })));
check("RLS: kasir tidak bisa ubah pengeluaran", denied(await kdb.from("expenses").update({ amount: 1 }).eq("id", exp.id).select()));
check("RLS: kasir tidak bisa hapus pengeluaran", denied(await kdb.from("expenses").delete().eq("id", exp.id).select()));
check("RLS: pengeluaran utuh", Number((await sdb.from("expenses").select("amount").eq("id", exp.id).single()).data.amount) === 45000);
check("RLS: tidak ada baris 'UJI rls' yang lolos", (await sdb.from("expenses").select("id").eq("description", "UJI rls")).data.length === 0);

// ---------- gallery ----------
await go(ks, "/barber/galeri");
await ks.setInputFiles("input[aria-label='Pilih foto Galeri barber']", { name: "galeri.png", mimeType: "image/png", buffer: buf });
let shown = false; try { await ks.locator("main li img").first().waitFor({ timeout: 20000 }); shown = true; } catch {}
const gm = (await sdb.from("media_files").select("id, storage_path, ref_id, business, uploaded_by").eq("ref_table", "barber_gallery")).data;
check("galeri: kasir unggah foto tampil", shown, (await ks.locator("[role=alert]").allTextContents()).join(" "));
check("galeri: media_files barber_gallery, ref_id null, path barber/gallery/", gm.length === 1 && gm[0].ref_id === null && gm[0].business === "barber" && gm[0].storage_path.startsWith("barber/gallery/") && gm[0].uploaded_by === kdb.uid, JSON.stringify(gm));
check("galeri: kasir tidak melihat tombol hapus", (await ks.locator("button[aria-label^='Hapus foto']").count()) === 0);
check("RLS: kasir tidak bisa hapus baris media_files", denied(await kdb.from("media_files").delete().eq("id", gm[0].id).select()));
r = await kdb.storage.from("gallery").remove([gm[0].storage_path]);
check("Storage: kasir tidak bisa hapus file galeri", (r.data ?? []).length === 0);
r = await kdb.storage.from("gallery").upload(`kost/rooms/uji-${Date.now()}.webp`, buf, { contentType: "image/webp" });
check("Storage: kasir tidak bisa unggah ke gallery/kost/", !!r.error, r.error?.message);
r = await kdb.storage.from("media").upload(`kost/tenants/uji-${Date.now()}.webp`, buf, { contentType: "image/webp" });
check("Storage: kasir tidak bisa unggah ke media/kost/", !!r.error, r.error?.message);
check("RLS: kasir tidak bisa daftarkan media_files path kost", denied(await kdb.from("media_files").insert({ business: "barber", storage_path: "kost/rooms/x.webp", ref_table: "barber_gallery" }).select()));

// ---------- admin kost ----------
const kt = await login(creds.kost);
for (const p of ["/barber/booking", "/barber/pengeluaran", "/barber/galeri"]) check(`admin kost ditolak ${p}`, (await go(kt, p)) === "/kost", pathOf(kt));
const kodb = await db(creds.kost);
check("RLS: admin kost tidak bisa baca booking", (await kodb.from("bookings").select("id")).data?.length === 0);
r = await kodb.rpc("set_booking_status", { p_booking_id: BK.F, p_status: "dikonfirmasi" });
check("RPC: admin kost ditolak set_booking_status", r.error?.message === "Tidak diizinkan", r.error?.message);
check("RLS: admin kost tidak bisa baca pengeluaran barber", (await kodb.from("expenses").select("id").eq("business", "barber")).data?.length === 0);
check("RLS: admin kost tidak bisa catat pengeluaran barber", denied(await kodb.from("expenses").insert({ business: "barber", category_id: barberCat, amount: 1000, expense_date: today }).select()));
r = await kodb.storage.from("gallery").upload(`barber/gallery/uji-${Date.now()}.webp`, buf, { contentType: "image/webp" });
check("Storage: admin kost tidak bisa unggah ke gallery/barber/", !!r.error, r.error?.message);
r = await anon.rpc("set_booking_status", { p_booking_id: BK.F, p_status: "dikonfirmasi" });
check("RPC: anonim ditolak set_booking_status", !!r.error, r.error?.message);

// ---------- Super Admin ----------
await go(sa, "/barber/pengeluaran");
check("SA: melihat pengeluaran kasir dengan nama pencatat", (await sa.textContent("main")).includes("UJI pomade") && (await sa.textContent("main")).includes("Uji Kasir"));
await go(sa, `/barber/booking?tanggal=${bookingDate}`);
check("SA: daftar booking tampil", (await sa.locator("main li", { hasText: "UJI Booking" }).count()) === 6);
await go(sa, "/barber/galeri");
check("SA: tombol hapus foto tampil", (await sa.locator("button[aria-label^='Hapus foto']").count()) === 1);
await sa.locator("button[aria-label^='Hapus foto']").first().click();
await sa.locator("dialog[open]").getByRole("button", { name: "Hapus" }).click();
await dialogGone(sa);
// The list re-renders after the dialog closes: wait for the photo to leave the page too.
await sa.waitForFunction((sel) => document.querySelectorAll(sel).length === 0, "main li img", { timeout: 10000 }).catch(() => {});
const gm2 = (await sdb.from("media_files").select("id").eq("ref_table", "barber_gallery")).data;
const left = (await sdb.storage.from("gallery").list("barber/gallery")).data ?? [];
check("SA: hapus foto galeri (baris + file)", gm2.length === 0 && left.length === 0 && (await sa.locator("main li img").count()) === 0, `rows=${gm2.length} files=${left.length}`);
await go(sa, "/barber/transaksi");
check("SA: transaksi dari booking tampil di Semua Transaksi", (await sa.textContent("main")).includes("UJI Booking A"));

await go(sa, "/pengaturan/akun");
for (const k of ["kasir", "kost"]) {
  await card(sa, creds[k].email).getByRole("button", { name: "Nonaktifkan", exact: true }).click(); await submit(sa);
  check(`akun uji ${k} dinonaktifkan lagi`, (await card(sa, creds[k].email).textContent()).includes("Aktifkan"));
}
await browser.close();

import { BASE, SA, creds, check, pathOf, db, launchBrowser, out, anon as anonClient, dialogGone } from "../lib.mjs";

const sdb = await db(SA);
const anon = anonClient();
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
const addDays = (iso, n) => { const t = new Date(iso + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const addMonths = (iso, n) => { const [y, m, d] = iso.split("-").map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(d, last)); return t.toISOString().slice(0, 10); };
const denied = (r) => !!r.error || (Array.isArray(r.data) && r.data.length === 0);
// Same rule as generate_rent_invoices(): anchored to start, up to today+7, not after end, skip periods ended before entry.
function expected({ start, end, entered, yearly, dueDays = 5 }) {
  const res = []; const horizon = addDays(today, 7);
  for (let n = 0; n < 1200; n++) {
    const s = addMonths(start, yearly ? 12 * n : n);
    if (s > horizon || (end && s > end)) break;
    const pe = addDays(addMonths(start, yearly ? 12 * (n + 1) : n + 1), -1);
    if (pe >= entered) res.push({ period_start: s, period_end: pe, due_date: addDays(s, dueDays) });
  }
  return res;
}

// ---------- guard: no real active tenants (generate affects all active tenants) ----------
const realActive = (await sdb.from("tenants").select("id").eq("status", "aktif")).data;
if (realActive.length) { console.log("ABORT: ada penghuni aktif asli; uji pembuatan tagihan dilewati agar data asli tidak berubah."); process.exit(1); }

// ---------- setup ----------
const R = {};
const roomDefs = [["UJ11", 900000, "bulanan"], ["UJ12", 9000000, "tahunan"], ["UJ13", 800000, "bulanan"], ["UJ14", 700000, "bulanan"], ["UJ15", 600000, "bulanan"]];
for (const [i, [n, price, period]] of roomDefs.entries()) {
  const r = await sdb.from("rooms").insert({ room_number: n, floor: 1, sort_order: 900 + i, price, price_period: period, description: "UJI" }).select("id").single();
  if (r.error) throw new Error(r.error.message);
  R[n] = r.data.id;
}
const ym2 = addMonths(today.slice(0, 8) + "01", -2).slice(0, 7);
const T = {};
const tdefs = {
  T1: { room: "UJ11", full_name: "UJI Satu Bulanan", phone: "081211110001", start_date: `${ym2}-10`, created_at: `${ym2}-10T05:00:00+07:00` },
  T2: { room: "UJ12", full_name: "UJI Dua Tahunan", phone: "081211110002", start_date: addDays(today, -10), end_date: addDays(today, 20) },
  T3: { room: "UJ13", full_name: "UJI Tiga Akhir Bulan", phone: "081211110003", start_date: "2026-08-31", end_date: "2026-11-15", created_at: "2026-08-31T05:00:00+07:00" },
  T5: { room: "UJ14", full_name: "UJI Lima Baru Dicatat", phone: "081211110005", start_date: addDays(today, -75) },
};
for (const [k, t] of Object.entries(tdefs)) {
  const { room, ...row } = t;
  const r = await sdb.from("tenants").insert({ ...row, room_id: R[room] }).select("id, created_at").single();
  if (r.error) throw new Error(`${k}: ${r.error.message}`);
  T[k] = r.data.id;
  t.entered = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(r.data.created_at));
}
const EXP = {
  T1: expected({ start: tdefs.T1.start_date, entered: tdefs.T1.entered }),
  T2: expected({ start: tdefs.T2.start_date, end: tdefs.T2.end_date, entered: tdefs.T2.entered, yearly: true }),
  T3: expected({ start: "2026-08-31", end: "2026-11-15", entered: tdefs.T3.entered }),
  T5: expected({ start: tdefs.T5.start_date, entered: tdefs.T5.entered }),
};
const total = Object.values(EXP).reduce((s, e) => s + e.length, 0);
check("setup: 5 kamar UJI, 4 penghuni (bulanan, tahunan, akhir bulan, baru dicatat)", Object.keys(T).length === 4, JSON.stringify(Object.fromEntries(Object.entries(EXP).map(([k, v]) => [k, v.length]))));
const pm = Object.fromEntries((await sdb.from("payment_methods").select("id, name")).data.map((p) => [p.name, p.id]));

const browser = await launchBrowser();
async function login(c, viewport = { width: 390, height: 844 }) {
  const ctx = await browser.newContext({ viewport, hasTouch: viewport.width < 500 });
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
  await p.waitForLoadState("networkidle"); await p.waitForTimeout(700);
}
const card = (p, text) => p.locator("article", { hasText: text });
const sa = await login(SA, { width: 1280, height: 1000 });
await go(sa, "/pengaturan/akun");
for (const k of ["kasir", "kost"]) {
  const b = card(sa, creds[k].email).getByRole("button", { name: "Aktifkan", exact: true });
  if (await b.count()) { await b.click(); await submit(sa); }
}
const kdb = await db(creds.kost), cdb = await db(creds.kasir);
const png = await sa.evaluate(() => { const c = document.createElement("canvas"); c.width = 800; c.height = 1000; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 800, 1000); g.fillStyle = "#111"; g.font = "bold 80px sans-serif"; g.fillText("UJI BUKTI", 180, 500); return c.toDataURL("image/png"); });
const buf = Buffer.from(png.split(",")[1], "base64");
const img = (name) => ({ name, mimeType: "image/png", buffer: buf });

// ---------- admin kost: generate ----------
const ko = await login(creds.kost);
check("admin kost: tab Denah, Tagihan, Pengeluaran, Galeri", (await ko.getByRole("navigation", { name: "Menu kost" }).textContent()).replace(/\s/g, "") === "DenahTagihanPengeluaranGaleri");
await go(ko, "/kost/tagihan");
check("tagihan: kosong sebelum dibuat", (await ko.textContent("main")).includes("Tidak ada tagihan"));
await ko.getByRole("button", { name: "Buat tagihan jatuh tempo" }).click();
await ko.waitForFunction(() => /tagihan baru dibuat|Tidak ada tagihan baru|Gagal/.test(document.querySelector("main").textContent), null, { timeout: 20000 });
await ko.waitForLoadState("networkidle"); await ko.waitForTimeout(800);
check(`generate: pesan '${total} tagihan baru dibuat.'`, (await ko.textContent("main")).includes(`${total} tagihan baru dibuat.`), (await ko.textContent("header")).replace(/\s+/g, " ").slice(0, 200));
const inv = (await sdb.from("rent_invoices").select("*").in("tenant_id", Object.values(T)).order("period_start")).data;
for (const [k, exp] of Object.entries(EXP)) {
  const got = inv.filter((i) => i.tenant_id === T[k]).map((i) => ({ period_start: i.period_start, period_end: i.period_end, due_date: i.due_date }));
  check(`generate ${k}: periode, akhir periode, jatuh tempo (+5 hari) tepat`, JSON.stringify(got) === JSON.stringify(exp), `got ${JSON.stringify(got)} exp ${JSON.stringify(exp)}`);
}
const price = { [T.T1]: 900000, [T.T2]: 9000000, [T.T3]: 800000, [T.T5]: 700000 };
check("generate: nominal = harga kamar, status belum_bayar, created_by admin kost", inv.length === total && inv.every((i) => Number(i.amount) === price[i.tenant_id] && i.status === "belum_bayar" && i.created_by === kdb.uid));
check("generate T3: anchoring akhir bulan (31 Agu, 30 Sep, 31 Okt) dan berhenti di end_date", EXP.T3.map((e) => e.period_start).join(",") === "2026-08-31,2026-09-30,2026-10-31");
check("generate T5: periode yang berakhir sebelum dicatat tidak dibuat", EXP.T5.length >= 1 && EXP.T5.every((e) => e.period_end >= today));
await ko.getByRole("button", { name: "Buat tagihan jatuh tempo" }).click();
await ko.waitForFunction(() => document.querySelector("main").textContent.includes("Tidak ada tagihan baru"), null, { timeout: 20000 });
check("generate kedua: tidak membuat duplikat", (await sdb.from("rent_invoices").select("id", { count: "exact", head: true }).in("tenant_id", Object.values(T))).count === total);
await go(ko, "/kost/tagihan");
const overdueExp = inv.filter((i) => i.due_date < today).length;
check(`tagihan: ${overdueExp} kartu bertanda Telat (lime)`, (await ko.locator("main li.bg-accent").count()) === overdueExp && (await ko.locator("main li span", { hasText: /^Telat$/ }).count()) === overdueExp);
const statText = await ko.textContent("header");
check("ringkasan: belum lunas dan telat", new RegExp(`(^|\\D)${total}\\s*Belum lunas`).test(statText) && new RegExp(`(^|\\D)${overdueExp}\\s*Telat`).test(statText), statText.replace(/\s+/g, " "));
const wa = await ko.locator("main li", { hasText: "Kamar UJ11" }).first().getByRole("link", { name: "Ingatkan via WhatsApp" }).getAttribute("href");
check("WA pengingat: wa.me/62812… dengan pesan tagihan", wa.startsWith("https://wa.me/6281211110001?text=") && decodeURIComponent(wa).includes("pengingat tagihan kost kamar UJ11"), decodeURIComponent(wa).slice(0, 120));

// ---------- payments via UI ----------
const t1inv = inv.filter((i) => i.tenant_id === T.T1);
const st = async (id) => (await sdb.from("v_rent_invoices").select("status, paid_amount, remaining_amount").eq("id", id).single()).data;
const payOpen = async () => { await ko.locator("main li", { hasText: "Kamar UJ11" }).first().getByRole("button", { name: "Catat bayar" }).click(); await ko.waitForSelector("dialog[open] #p-amount"); };
await payOpen();
check("bayar: jumlah bawaan = sisa tagihan", (await ko.inputValue("#p-amount")).replace(/\D/g, "") === "900000", await ko.inputValue("#p-amount"));
await ko.fill("#p-amount", "400000"); await ko.selectOption("#p-payment_method_id", pm.Tunai); await submit(ko);
let s0 = await st(t1inv[0].id);
check("bayar sebagian 400.000: status sebagian (trigger)", s0.status === "sebagian" && Number(s0.paid_amount) === 400000, JSON.stringify(s0));
check("UI: pesan 'Pembayaran sebagian dicatat.'", (await ko.textContent("main")).includes("Pembayaran sebagian dicatat."));
await payOpen();
check("bayar lagi: bawaan = sisa 500.000", (await ko.inputValue("#p-amount")).replace(/\D/g, "") === "500000");
await ko.selectOption("#p-payment_method_id", pm.Tunai); await submit(ko);
s0 = await st(t1inv[0].id);
check("bayar sisa: status lunas (trigger)", s0.status === "lunas" && Number(s0.remaining_amount) === 0, JSON.stringify(s0));
check("UI: pesan 'Tagihan lunas'", (await ko.textContent("main")).includes("Tagihan lunas"));
await payOpen();
await ko.fill("#p-amount", "1000000"); await ko.selectOption("#p-payment_method_id", pm.Tunai); await submit(ko);
check("bayar melebihi sisa ditolak (form)", (await ko.textContent("dialog[open]")).includes("Jumlah melebihi sisa tagihan"));
await ko.fill("#p-amount", "900000"); await ko.selectOption("#p-payment_method_id", pm.QRIS);
const btn = ko.locator("dialog[open] button[type=submit]");
check("QRIS: tombol simpan terkunci sampai ada foto bukti", (await btn.isDisabled()) && (await btn.textContent()).includes("Ambil foto bukti dulu"));
await ko.setInputFiles("dialog[open] input[aria-label='Foto bukti bayar']", img("bukti.png"));
await ko.waitForFunction(() => { const b = document.querySelector("dialog[open] button[type=submit]"); return b && !b.disabled; }, null, { timeout: 20000 });
await submit(ko);
const p1 = (await sdb.from("rent_payments").select("*").eq("invoice_id", t1inv[1].id)).data;
check("QRIS + bukti: tersimpan, path kost/proofs/{uid}/uuid.webp, lunas", p1.length === 1 && new RegExp(`^kost/proofs/${kdb.uid}/[0-9a-f-]{36}\\.webp$`).test(p1[0].proof_path) && (await st(t1inv[1].id)).status === "lunas", JSON.stringify(p1[0]?.proof_path));
await go(ko, "/kost/tagihan?status=lunas");
const lunasCards = ko.locator("main li", { hasText: "Kamar UJ11" });
check("filter Lunas: 2 tagihan UJ11 dengan 3 baris riwayat pembayaran", (await lunasCards.count()) === 2 && (await ko.locator("ul[aria-label='Riwayat pembayaran'] li").count()) === 3);
const proofHref = await ko.getByRole("link", { name: "Bukti" }).first().getAttribute("href");
const pr = await fetch(proofHref);
check("bukti: signed URL bisa dibuka (200, image/webp)", pr.status === 200 && pr.headers.get("content-type") === "image/webp");
check("tagihan lunas: tanpa tombol Catat bayar", (await lunasCards.getByRole("button", { name: "Catat bayar" }).count()) === 0);

// ---------- reminders, room page, tenant page ----------
await go(ko, "/kost/tagihan");
const mainText = await ko.textContent("main");
check("pengingat kontrak: UJ13 'Lewat sejak', UJ12 'Berakhir'", mainText.includes("Kontrak akan berakhir") && mainText.includes("Kamar UJ13 · UJI Tiga Akhir Bulan") && mainText.includes("Lewat sejak") && mainText.includes("Kamar UJ12 · UJI Dua Tahunan"));
const cwa = await ko.locator("a[href*='wa.me/6281211110002']").first().getAttribute("href");
check("pengingat kontrak: WA dengan pesan perpanjangan", decodeURIComponent(cwa).includes("kontrak kost kamar UJ12 berakhir"));
await go(ko, `/kost/kamar/${R.UJ11}`);
check("halaman kamar: bagian Tagihan penghuni dengan semua tagihan T1", (await ko.textContent("main")).includes("Tagihan penghuni") && (await ko.locator("main li", { hasText: "Jatuh tempo" }).count()) === t1inv.length);
await ko.setInputFiles("input[aria-label='Pilih foto Kamar UJ11']", img("kamar.png"));
await ko.waitForFunction(() => document.querySelectorAll("main img").length > 0, null, { timeout: 20000 }); await ko.waitForTimeout(800);
const rp = (await sdb.from("media_files").select("*").eq("ref_table", "rooms").eq("ref_id", R.UJ11)).data;
check("foto kamar: admin kost bisa unggah (gallery kost/rooms/{id}/)", rp.length === 1 && rp[0].uploaded_by === kdb.uid && rp[0].storage_path.startsWith(`kost/rooms/${R.UJ11}/`));
check("foto kamar: admin kost tidak melihat tombol hapus", (await ko.locator("button[aria-label^='Hapus foto']").count()) === 0);
await go(ko, `/kost/penghuni/${T.T3}`);
check("halaman penghuni: 3 tagihan T3", (await ko.locator("main li", { hasText: "Jatuh tempo" }).count()) === 3);

// ---------- expenses ----------
await go(ko, "/kost/pengeluaran");
await ko.getByRole("button", { name: "Catat Pengeluaran" }).click();
const cats = await ko.locator("#e-category_id option").allTextContents();
check("pengeluaran kost: dialog + hanya kategori kost", (await ko.textContent("dialog[open]")).includes("Catat pengeluaran kost") && cats.includes("Listrik") && !cats.includes("Belanja Bahan"), cats.join(","));
await ko.selectOption("#e-category_id", { label: "Listrik" }); await ko.fill("#e-amount", "250000"); await ko.fill("#e-expense_date", addDays(today, -8)); await submit(ko);
check("pengeluaran: 8 hari ke belakang ditolak", (await ko.textContent("dialog[open]")).includes("7 hari ke belakang"));
await ko.fill("#e-expense_date", today); await ko.fill("#e-description", "UJI token listrik");
await ko.setInputFiles("dialog[open] input[aria-label='Foto nota']", img("nota.png"));
await ko.waitForFunction(() => { const b = document.querySelector("dialog[open] button[type=submit]"); return b && !b.disabled; }, null, { timeout: 20000 });
await ko.waitForTimeout(1500);
await submit(ko);
const ex = (await sdb.from("expenses").select("*").eq("created_by", kdb.uid)).data;
check("pengeluaran kost tersimpan: business kost, nota kost/receipts/{uid}/", ex.length === 1 && ex[0].business === "kost" && Number(ex[0].amount) === 250000 && (ex[0].receipt_path ?? "").startsWith(`kost/receipts/${kdb.uid}/`), JSON.stringify(ex[0] ?? null)?.slice(0, 160));
check("pengeluaran: daftar + Lihat nota", (await ko.textContent("main")).includes("UJI token listrik") && (await ko.getByRole("link", { name: "Lihat nota" }).count()) === 1);

// ---------- gallery ----------
await go(ko, "/kost/galeri");
await ko.setInputFiles("input[aria-label='Pilih foto Galeri kost']", img("galeri.png"));
await ko.waitForFunction(() => document.querySelectorAll("main img").length > 0, null, { timeout: 20000 }); await ko.waitForTimeout(800);
const gm = (await sdb.from("media_files").select("*").eq("ref_table", "kost_gallery")).data;
check("galeri kost: admin kost unggah, path kost/gallery/, ref_id null", gm.length === 1 && gm[0].business === "kost" && gm[0].ref_id === null && gm[0].storage_path.startsWith("kost/gallery/"));
check("galeri kost: admin kost tidak melihat tombol hapus", (await ko.locator("button[aria-label^='Hapus foto']").count()) === 0);
check("admin kost: /pengaturan/tagihan-kost ditolak", (await go(ko, "/pengaturan/tagihan-kost")) === "/kost");
await go(ko, "/kost/tagihan");
await ko.screenshot({ path: out("shots/kost-b-390.png"), fullPage: true });

// ---------- RLS: admin kost ----------
let r;
const t5inv = inv.find((i) => i.tenant_id === T.T5);
r = await kdb.from("rent_invoices").insert({ tenant_id: T.T5, room_id: R.UJ14, period_start: addDays(today, 100), period_end: addDays(today, 130), amount: 1, due_date: addDays(today, 100) }).select("id");
check("RLS: admin kost tidak bisa insert tagihan langsung", denied(r), r.error?.message);
r = await kdb.from("rent_invoices").update({ status: "lunas", amount: 1 }).eq("id", t5inv.id).select("id");
check("RLS: admin kost tidak bisa ubah tagihan (status/nominal)", denied(r) && (await st(t5inv.id)).status === "belum_bayar");
r = await kdb.from("rent_invoices").delete().eq("id", t5inv.id).select("id");
check("RLS: admin kost tidak bisa hapus tagihan", denied(r));
const pay = (o) => kdb.from("rent_payments").insert({ invoice_id: t5inv.id, amount: 100000, paid_at: today, payment_method_id: pm.Tunai, ...o }).select("id");
r = await pay({ paid_at: addDays(today, 1) }); check("RLS: bayar tanggal masa depan ditolak", denied(r), r.error?.message);
r = await pay({ paid_at: addDays(today, -8) }); check("RLS: bayar 8 hari ke belakang ditolak", denied(r), r.error?.message);
r = await pay({ payment_method_id: pm.QRIS }); check("RLS: QRIS tanpa bukti ditolak", denied(r), r.error?.message);
r = await pay({ payment_method_id: pm.QRIS, proof_path: `barber/proofs/${kdb.uid}/x.webp` }); check("RLS: path bukti di luar kost/proofs ditolak", denied(r), r.error?.message);
r = await pay({ payment_method_id: pm.QRIS, proof_path: `kost/proofs/${sdb.uid}/x.webp` }); check("RLS: path bukti folder orang lain ditolak", denied(r), r.error?.message);
r = await pay({ created_by: sdb.uid }); check("RLS: created_by palsu ditolak", denied(r), r.error?.message);
r = await pay({ payment_method_id: null }); check("RLS: tanpa metode bayar ditolak", denied(r), r.error?.message);
const inactive = (await sdb.from("payment_methods").insert({ name: "UJI Nonaktif", is_active: false }).select("id").single()).data.id;
r = await pay({ payment_method_id: inactive }); check("RLS: metode nonaktif ditolak", denied(r), r.error?.message);
r = await pay({ amount: 700001 }); check("trigger: bayar melebihi sisa ditolak (P0001)", r.error?.code === "P0001" && r.error.message.includes("melebihi sisa"), r.error?.message);
r = await pay({}); check("RLS: pembayaran sah (Tunai, hari ini) diterima", !r.error && (await st(t5inv.id)).status === "sebagian", r.error?.message);
const pid = r.data?.[0]?.id;
r = await kdb.from("rent_payments").update({ amount: 700000 }).eq("id", pid).select("id"); check("RLS: admin kost tidak bisa ubah pembayaran", denied(r) && (await st(t5inv.id)).status === "sebagian");
r = await kdb.from("rent_payments").delete().eq("id", pid).select("id"); check("RLS: admin kost tidak bisa hapus pembayaran", denied(r));

// ---------- status always derived (Super Admin too) ----------
const t2inv = inv.find((i) => i.tenant_id === T.T2);
r = await sdb.from("rent_invoices").update({ status: "lunas" }).eq("id", t2inv.id).select("status").single();
check("trigger: Super Admin set status lunas tanpa bayar -> tetap belum_bayar", r.data?.status === "belum_bayar", JSON.stringify(r.data ?? r.error));
await sdb.from("rent_payments").insert({ invoice_id: t2inv.id, amount: 1000000, paid_at: today, payment_method_id: pm.Tunai });
r = await sdb.from("rent_invoices").update({ amount: 1000000 }).eq("id", t2inv.id).select("status").single();
check("trigger: nominal diturunkan = terbayar -> lunas", r.data?.status === "lunas");
r = await sdb.from("rent_invoices").update({ amount: 9000000 }).eq("id", t2inv.id).select("status").single();
check("trigger: nominal dikembalikan -> sebagian", r.data?.status === "sebagian");
r = await sdb.from("rent_payments").insert({ invoice_id: t2inv.id, amount: 8000001, paid_at: today, payment_method_id: pm.Tunai }).select("id");
check("trigger: Super Admin juga tidak bisa bayar melebihi sisa", r.error?.code === "P0001");

// ---------- kasir / anon ----------
const ks = await login(creds.kasir, { width: 1024, height: 1366 });
for (const p of ["/kost/tagihan", "/kost/pengeluaran", "/kost/galeri", "/pengaturan/tagihan-kost"]) check(`kasir: ${p} dialihkan`, !(await go(ks, p)).startsWith(p), pathOf(ks));
for (const t of ["rent_invoices", "rent_payments", "v_rent_invoices"]) { r = await cdb.from(t).select("*").limit(3); check(`RLS: kasir tidak bisa membaca ${t}`, denied(r)); }
r = await cdb.rpc("generate_rent_invoices"); check("RPC: kasir ditolak generate_rent_invoices", r.error?.code === "42501", r.error?.message);
r = await anon.rpc("generate_rent_invoices"); check("RPC: anonim ditolak generate_rent_invoices", !!r.error, r.error?.message);
r = await cdb.storage.from("media").createSignedUrl(p1[0].proof_path, 60); check("storage: kasir tidak bisa membuka bukti bayar kost", !!r.error);
r = await cdb.from("expenses").select("id").eq("business", "kost"); check("RLS: kasir tidak bisa membaca pengeluaran kost", denied(r));
r = await kdb.from("expenses").select("id").eq("business", "barber"); check("RLS: admin kost tidak bisa membaca pengeluaran barber", denied(r));

// ---------- Super Admin ----------
await go(sa, "/pengaturan/tagihan-kost");
await sa.fill("#r-due", "40"); await sa.getByRole("button", { name: "Simpan pengaturan" }).click();
await sa.waitForSelector("#r-due[aria-invalid=true]", { timeout: 10000 }).catch(() => {});
check("pengaturan: jatuh tempo 40 ditolak", (await sa.locator("#r-due[aria-invalid=true]").count()) === 1);
await sa.fill("#r-due", "3"); await sa.getByRole("button", { name: "Simpan pengaturan" }).click();
await sa.waitForFunction(() => document.querySelector("main").textContent.includes("Pengaturan tagihan disimpan"), null, { timeout: 10000 });
const t6 = (await kdb.from("tenants").insert({ room_id: R.UJ15, full_name: "UJI Enam", start_date: today }).select("id").single()).data.id;
await go(sa, "/kost/tagihan");
await sa.getByRole("button", { name: "Buat tagihan jatuh tempo" }).click();
await sa.waitForFunction(() => /tagihan baru dibuat/.test(document.querySelector("main").textContent), null, { timeout: 20000 });
const t6inv = (await sdb.from("rent_invoices").select("due_date, created_by").eq("tenant_id", t6)).data;
check("pengaturan 3 hari: tagihan baru jatuh tempo +3 hari (dibuat Super Admin)", t6inv.length === 1 && t6inv[0].due_date === addDays(today, 3) && t6inv[0].created_by === sdb.uid, JSON.stringify(t6inv));
await go(sa, "/pengaturan/tagihan-kost");
await sa.fill("#r-due", "5"); await sa.getByRole("button", { name: "Simpan pengaturan" }).click();
await sa.waitForFunction(() => document.querySelector("main").textContent.includes("Pengaturan tagihan disimpan"), null, { timeout: 10000 });
check("pengaturan dikembalikan ke 5", (await sdb.from("app_settings").select("value").eq("key", "rent_due_days").single()).data.value === "5");
await go(sa, "/kost/pengeluaran");
check("SA: melihat pengeluaran admin kost dengan nama pencatat", (await sa.textContent("main")).includes("Uji Admin Kost"));
await go(sa, `/kost/kamar/${R.UJ11}`);
await sa.locator("button[aria-label^='Hapus foto']").first().click();
await sa.locator("dialog[open]").getByRole("button", { name: "Hapus" }).click(); await dialogGone(sa);
check("SA: hapus foto kamar", (await sdb.from("media_files").select("id").eq("ref_table", "rooms").eq("ref_id", R.UJ11)).data.length === 0);
await go(sa, "/kost/galeri");
await sa.locator("button[aria-label^='Hapus foto']").first().click();
await sa.locator("dialog[open]").getByRole("button", { name: "Hapus" }).click(); await dialogGone(sa);
check("SA: hapus foto galeri kost (baris + file)", (await sdb.from("media_files").select("id").eq("ref_table", "kost_gallery")).data.length === 0 && ((await sdb.storage.from("gallery").list("kost/gallery")).data ?? []).length === 0);

await go(sa, "/pengaturan/akun");
for (const k of ["kasir", "kost"]) {
  await card(sa, creds[k].email).getByRole("button", { name: "Nonaktifkan", exact: true }).click(); await submit(sa);
  check(`akun uji ${k} dinonaktifkan lagi`, (await card(sa, creds[k].email).textContent()).includes("Aktifkan"));
}
await browser.close();

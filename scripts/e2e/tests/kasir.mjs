import { BASE, SA, creds, check, pathOf, db, launchBrowser, anon as anonClient } from "../lib.mjs";

const sdb = await db(SA);

// ---------- setup (Super Admin, test data named "UJI ...") ----------
const svc = Object.fromEntries((await sdb.from("services").select("id, name, price, category_id").eq("is_active", true)).data.map((s) => [s.name, s]));
const cat = Object.fromEntries((await sdb.from("service_categories").select("id, name")).data.map((c) => [c.name, c.id]));
const pm = Object.fromEntries((await sdb.from("payment_methods").select("id, name")).data.map((p) => [p.name, p.id]));
const mk = async (name, type, value) => (await sdb.from("barbers").insert({ name, commission_type: type, commission_value: value }).select("id").single()).data.id;
const B = {
  persen: await mk("UJI Persen", "persen", 37.5),
  nominal: await mk("UJI Nominal", "nominal_per_layanan", 15000),
  gaji: await mk("UJI Gaji", "gaji_tetap", 3000000),
  override: await mk("UJI Override", "persen", 30),
};
await sdb.from("barber_category_commissions").insert({ barber_id: B.override, category_id: cat["Haircut"], commission_type: "nominal_per_layanan", commission_value: 20000 });

const browser = await launchBrowser();
async function login(c, viewport = { width: 1280, height: 900 }) {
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
  await p.waitForFunction(() => { const b = document.querySelector("dialog[open] button[type=submit]"); return !b || !b.textContent.includes("…"); }, null, { timeout: 15000 });
  await p.waitForLoadState("networkidle"); await p.waitForTimeout(400);
}
const card = (p, text) => p.locator("article", { hasText: text });

const sa = await login(SA);

// payment method toggle
await go(sa, "/pengaturan/metode-pembayaran");
check("metode bayar: QRIS bertanda Wajib bukti foto", (await sa.locator("article", { hasText: "QRIS" }).filter({ hasNotText: "Midtrans" }).textContent()).includes("Wajib bukti foto"));
check("metode bayar: Tunai tanpa tanda", !(await card(sa, "Tunai").textContent()).includes("Wajib bukti foto"));
await sa.getByRole("button", { name: /^Tambah Metode/ }).click();
await sa.fill("#f-name", "UJI Metode"); await sa.check("#f-requires_proof"); await submit(sa);
const um = (await sdb.from("payment_methods").select("id, requires_proof").eq("name", "UJI Metode").single()).data;
check("metode bayar: tambah dengan Wajib bukti foto", um?.requires_proof === true && (await card(sa, "UJI Metode").textContent()).includes("Wajib bukti foto"));
await card(sa, "UJI Metode").getByRole("button", { name: "Ubah", exact: true }).click();
await sa.uncheck("#f-requires_proof"); await submit(sa);
check("metode bayar: matikan Wajib bukti foto", (await sdb.from("payment_methods").select("requires_proof").eq("id", um.id).single()).data.requires_proof === false);

// enable test accounts
await go(sa, "/pengaturan/akun");
for (const k of ["kasir", "kost"]) {
  const b = card(sa, creds[k].email).getByRole("button", { name: "Aktifkan", exact: true });
  if (await b.count()) { await b.click(); await submit(sa); }
}

// ---------- kasir UI (tablet size) ----------
const ks = await login(creds.kasir, { width: 1024, height: 1366 });
const kdb = await db(creds.kasir);
check("kasir masuk ke /barber/kasir", pathOf(ks) === "/barber/kasir");
check("kasir tidak melihat tab Semua Transaksi", (await ks.getByRole("link", { name: "Semua Transaksi" }).count()) === 0);
check("kasir: daftar tukang cukur dari barbers_pick", (await ks.getByRole("radio", { name: "UJI Persen" }).count()) === 1);
check("kasir: halaman tanpa kata komisi", !(await ks.textContent("main")).toLowerCase().includes("komisi"));

const services = ks.locator("section[aria-labelledby=pilih-layanan]");
const cart = ks.locator("#keranjang");
async function tap(category, name, times = 1) {
  await services.getByRole("button", { name: category, exact: true }).click();
  for (let i = 0; i < times; i++) await services.getByRole("button", { name: new RegExp(`^Tambah ${name}(,|$)`) }).click();
}
async function saveTrx() {
  await cart.getByRole("button", { name: "Simpan Transaksi" }).click();
  await ks.waitForFunction(() => !document.querySelector("#keranjang")?.textContent.includes("Menyimpan…"), null, { timeout: 20000 });
  await ks.waitForLoadState("networkidle"); await ks.waitForTimeout(600);
  return (await cart.locator("[role=status], [role=alert]").first().textContent().catch(() => "")) ?? "";
}
const lastTrx = async (barberId) => (await sdb.from("barber_transactions").select("id, total, proof_path, customer_name, created_by, transaction_items(service_name, qty, price, commission_amount)").eq("barber_id", barberId).order("created_at", { ascending: false }).limit(1).single()).data;
const commissionOf = (t) => t.transaction_items.reduce((s, i) => s + Number(i.commission_amount), 0);
const itemOf = (t, name) => t.transaction_items.find((i) => i.service_name === name);

// Save button disabled until valid
check("kasir: Simpan nonaktif saat keranjang kosong", await cart.getByRole("button", { name: "Simpan Transaksi" }).isDisabled());

// T1 persen 37,5%
await ks.getByRole("radio", { name: "UJI Persen" }).click();
await tap("Haircut", "TRJ Cut", 2);
await tap("Additional Services", "Add-on TRJ Cut");
await tap("Treatment", "Hair Coloring");
await cart.getByLabel("Harga Hair Coloring").fill("175000");
check("kasir: harga layanan tidak fleksibel tidak punya input", (await cart.getByLabel("Harga TRJ Cut").count()) === 0);
check("kasir: pratinjau total 325.000", (await cart.textContent()).includes("Rp 325.000"));
await cart.getByRole("button", { name: "Tunai", exact: true }).click();
await cart.getByLabel("Nama pelanggan (opsional)").fill("UJI Pelanggan");
let msg = await saveTrx();
let t = await lastTrx(B.persen);
check("T1 persen: tersimpan, total dari DB tampil", msg.includes("tersimpan") && msg.includes("Rp 325.000"), msg);
check("T1 persen: total DB = 2×60.000 + 30.000 + 175.000 = 325.000", Number(t.total) === 325000, String(t.total));
check("T1 persen: komisi TRJ Cut 120.000×37,5% = 45.000", Number(itemOf(t, "TRJ Cut").commission_amount) === 45000);
check("T1 persen: komisi add-on 30.000×37,5% = 11.250", Number(itemOf(t, "Add-on TRJ Cut").commission_amount) === 11250);
check("T1 persen: komisi Hair Coloring 175.000×37,5% = 65.625 (harga fleksibel dipakai)", Number(itemOf(t, "Hair Coloring").price) === 175000 && Number(itemOf(t, "Hair Coloring").commission_amount) === 65625);
check("T1 persen: total komisi 121.875", commissionOf(t) === 121875, String(commissionOf(t)));
check("T1: nama pelanggan dan created_by kasir", t.customer_name === "UJI Pelanggan" && t.created_by === kdb.uid);
check("T1: keranjang dikosongkan", (await cart.textContent()).includes("Ketuk layanan"));
const T1 = t.id;

// T2 nominal
await ks.getByRole("radio", { name: "UJI Nominal" }).click();
await tap("Haircut", "TRJ Cut"); await tap("Additional Services", "Add-on TRJ Cut");
await cart.getByRole("button", { name: "Tunai", exact: true }).click();
await saveTrx(); t = await lastTrx(B.nominal);
check("T2 nominal: total 90.000, komisi 15.000 + 15.000 = 30.000", Number(t.total) === 90000 && commissionOf(t) === 30000, `${t.total} / ${commissionOf(t)}`);

// T3 gaji tetap
await ks.getByRole("radio", { name: "UJI Gaji" }).click();
await tap("Haircut", "TRJ Gentleman");
await cart.getByRole("button", { name: "Tunai", exact: true }).click();
await saveTrx(); t = await lastTrx(B.gaji);
check("T3 gaji tetap: total 80.000, komisi 0", Number(t.total) === 80000 && commissionOf(t) === 0, `${t.total} / ${commissionOf(t)}`);

// T4 override (Haircut nominal 20.000; other categories default 30%), QRIS with proof
await ks.getByRole("radio", { name: "UJI Override" }).click();
await tap("Haircut", "TRJ Cut", 2); await tap("Additional Services", "Add-on TRJ Cut");
await cart.getByRole("button", { name: "QRIS", exact: true }).click();
check("T4: QRIS meminta foto bukti, Simpan nonaktif", (await cart.textContent()).includes("wajib disertai foto bukti") && await cart.getByRole("button", { name: "Simpan Transaksi" }).isDisabled());
const png = await ks.evaluate(() => { const c = document.createElement("canvas"); c.width = 900; c.height = 1200; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 900, 1200); g.fillStyle = "#111"; g.font = "bold 90px sans-serif"; g.fillText("UJI QRIS", 230, 600); return c.toDataURL("image/png"); });
await ks.setInputFiles("input[aria-label='Foto bukti bayar']", { name: "bukti.png", mimeType: "image/png", buffer: Buffer.from(png.split(",")[1], "base64") });
await cart.getByText("Bukti siap").waitFor({ timeout: 20000 }).catch(() => {});
check("T4: bukti terunggah, Simpan aktif", (await cart.textContent()).includes("Bukti siap") && !(await cart.getByRole("button", { name: "Simpan Transaksi" }).isDisabled()));
await saveTrx(); t = await lastTrx(B.override);
check("T4 override: TRJ Cut 2× nominal 20.000 = 40.000", Number(itemOf(t, "TRJ Cut").commission_amount) === 40000);
check("T4 override: add-on ikut default 30% × 30.000 = 9.000", Number(itemOf(t, "Add-on TRJ Cut").commission_amount) === 9000);
check("T4 override: total 150.000, komisi 49.000", Number(t.total) === 150000 && commissionOf(t) === 49000, `${t.total} / ${commissionOf(t)}`);
check("T4: proof_path di folder kasir sendiri", new RegExp(`^barber/proofs/${kdb.uid}/[0-9a-f-]{36}\\.webp$`).test(t.proof_path ?? ""), t.proof_path);
const proofPath = t.proof_path;

// today list + recap. Real transactions of today (if any) are added to the expected totals.
const fmt = (n) => "Rp " + new Intl.NumberFormat("id-ID").format(n);
const dayStart = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date())}T00:00:00+07:00`).toISOString();
const realToday = ((await sdb.from("barber_transactions").select("total, proof_path, transaction_items(commission_amount)").gte("trx_at", dayStart).not("barber_id", "in", `(${Object.values(B).join(",")})`)).data ?? []);
const real = {
  n: realToday.length,
  total: realToday.reduce((a, t) => a + Number(t.total), 0),
  commission: realToday.reduce((a, t) => a + t.transaction_items.reduce((b, i) => b + Number(i.commission_amount), 0), 0),
  proofs: realToday.filter((t) => t.proof_path).length,
};
await go(ks, "/barber/kasir");
const main = await ks.textContent("main");
check(`kasir: rekap total ${fmt(645000 + real.total)} dan ${4 + real.n} transaksi (UJI + asli)`, main.includes(fmt(645000 + real.total)) && main.includes(`${4 + real.n} transaksi`), "");
check("kasir: rekap per tukang cukur", ["UJI Persen", "UJI Nominal", "UJI Gaji", "UJI Override"].every((n) => main.includes(n)));
check("kasir: daftar tanpa tombol ubah/hapus", (await ks.locator("section[aria-labelledby=hari-ini]").getByRole("button").count()) === 0);
check("kasir: tetap tanpa komisi di halaman", !main.toLowerCase().includes("komisi"));
check("kasir: /barber/transaksi dialihkan", (await go(ks, "/barber/transaksi")) === "/barber/kasir");

// mobile layout smoke
const mob = await login(creds.kasir, { width: 390, height: 844 });
await mob.getByRole("radio", { name: "UJI Persen" }).click();
await mob.locator("section[aria-labelledby=pilih-layanan]").getByRole("button", { name: /^Tambah TRJ Cut(,|$)/ }).click();
check("HP: bar keranjang muncul dengan total", ((await mob.locator("a[href='#keranjang']").textContent()) ?? "").includes("Rp 60.000"));
const tapSize = await mob.locator("section[aria-labelledby=pilih-layanan] button").first().boundingBox();
check("HP: kartu layanan besar (tinggi ≥ 44px)", tapSize && tapSize.height >= 44, JSON.stringify(tapSize));

// ---------- manual requests as kasir (RLS + RPC + triggers) ----------
const rpc = (args) => kdb.rpc("create_barber_transaction", { p_customer_name: "", p_proof_path: "", ...args });
let r = await rpc({ p_barber_id: B.persen, p_payment_method_id: pm["Tunai"], p_items: [{ service_id: svc["TRJ Cut"].id, qty: 1, price: 1 }] });
const forced = r.data ? (await sdb.from("transaction_items").select("price").eq("transaction_id", r.data.id).single()).data : null;
check("manual: harga TRJ Cut dikirim 1 → tersimpan 60.000 (dikunci trigger)", !r.error && Number(forced?.price) === 60000 && Number(r.data.total) === 60000, JSON.stringify(r.error ?? r.data));
const T5 = r.data?.id;
r = await kdb.from("transaction_items").insert({ transaction_id: T5, service_id: svc["TRJ Cut"].id, qty: 1, price: 1 }).select();
check("manual: insert item ke transaksi tersimpan ditolak", !!r.error || r.data.length === 0, r.error?.message);
r = await rpc({ p_barber_id: B.persen, p_payment_method_id: pm["Tunai"], p_items: [{ service_id: svc["Hair Coloring"].id, qty: 1, price: 0 }] });
check("manual: harga fleksibel 0 ditolak", r.error?.message?.includes("tidak valid"), r.error?.message);
r = await rpc({ p_barber_id: B.persen, p_payment_method_id: pm["QRIS"], p_items: [{ service_id: svc["TRJ Cut"].id, qty: 1 }] });
check("manual: QRIS tanpa bukti → 'Bukti pembayaran wajib untuk metode ini'", r.error?.message === "Bukti pembayaran wajib untuk metode ini", r.error?.message);
r = await rpc({ p_barber_id: B.persen, p_payment_method_id: pm["QRIS"], p_proof_path: `barber/proofs/${sdb.uid}/00000000-0000-0000-0000-000000000000.webp`, p_items: [{ service_id: svc["TRJ Cut"].id, qty: 1 }] });
check("manual: path bukti milik user lain ditolak", r.error?.message === "Path bukti pembayaran tidak valid", r.error?.message);
r = await rpc({ p_barber_id: B.persen, p_payment_method_id: pm["QRIS"], p_proof_path: `barber/proofs/${kdb.uid}/00000000-0000-0000-0000-000000000000.webp`, p_items: [{ service_id: svc["TRJ Cut"].id, qty: 1 }] });
check("manual: file bukti yang tidak ada ditolak", r.error?.message === "File bukti pembayaran tidak ditemukan", r.error?.message);
r = await rpc({ p_barber_id: B.persen, p_payment_method_id: pm["Tunai"], p_items: [] });
check("manual: keranjang kosong ditolak", r.error?.message === "Keranjang masih kosong", r.error?.message);
r = await kdb.from("barber_transactions").insert({ barber_id: B.persen, payment_method_id: pm["Tunai"] }).select();
check("manual: header tanpa item ditolak saat commit", !!r.error, r.error?.message);
const yest = new Date(Date.now() - 86400000).toISOString();
r = await kdb.from("barber_transactions").insert({ barber_id: B.persen, payment_method_id: pm["Tunai"], trx_at: yest }).select();
check("manual: tanggal mundur ditolak RLS", !!r.error, r.error?.message);
r = await kdb.from("barber_transactions").update({ total: 1 }).eq("id", T1).select();
check("RLS: kasir tidak bisa update transaksi", (!!r.error || r.data.length === 0));
r = await kdb.from("transaction_items").update({ price: 1, qty: 9 }).eq("transaction_id", T1).select();
check("RLS: kasir tidak bisa update item", (!!r.error || r.data.length === 0));
r = await kdb.from("transaction_items").delete().eq("transaction_id", T1).select();
check("RLS: kasir tidak bisa hapus item", (!!r.error || r.data.length === 0));
r = await kdb.from("barber_transactions").delete().eq("id", T1).select();
check("RLS: kasir tidak bisa hapus transaksi", (!!r.error || r.data.length === 0));
const t1 = (await sdb.from("barber_transactions").select("total, transaction_items(id)").eq("id", T1).single()).data;
check("RLS: T1 utuh (total 325.000, 3 item)", Number(t1.total) === 325000 && t1.transaction_items.length === 3);
const t5 = (await sdb.from("barber_transactions").select("total").eq("id", T5).single()).data;
check("RLS: T5 tetap 60.000 (tidak bisa ditambah item)", Number(t5.total) === 60000);
r = await kdb.storage.from("media").remove([proofPath]);
check("Storage: kasir tidak bisa hapus bukti", (r.data ?? []).length === 0);

// Yesterday's transaction: Super Admin moves T5 to yesterday
await sdb.from("barber_transactions").update({ trx_at: yest }).eq("id", T5);
r = await kdb.from("barber_transactions").select("id").eq("id", T5);
check("RLS: kasir tidak melihat transaksi kemarin", !r.error && r.data.length === 0);
r = await kdb.from("transaction_items").select("id").eq("transaction_id", T5);
check("RLS: kasir tidak melihat item transaksi kemarin", !r.error && r.data.length === 0);
r = await kdb.from("barber_transactions").select("id");
check("RLS: kasir hanya melihat transaksi hari ini (4 transaksi UI + 0 kemarin)", r.data.every((x) => x.id !== T5));

// admin kost
const kt = await login(creds.kost);
check("admin kost ditolak /barber/kasir", (await go(kt, "/barber/kasir")) === "/kost");
check("admin kost ditolak /barber/transaksi", (await go(kt, "/barber/transaksi")) === "/kost");
const kodb = await db(creds.kost);
check("RLS: admin kost tidak bisa baca transaksi barber", (await kodb.from("barber_transactions").select("id")).data?.length === 0);
r = await kodb.rpc("create_barber_transaction", { p_barber_id: B.persen, p_payment_method_id: pm["Tunai"], p_customer_name: "", p_items: [{ service_id: svc["TRJ Cut"].id, qty: 1 }] });
check("RPC: admin kost ditolak", !!r.error, r.error?.message);
r = await anonClient().rpc("create_barber_transaction", { p_barber_id: B.persen, p_payment_method_id: pm["Tunai"], p_customer_name: "", p_items: [{ service_id: svc["TRJ Cut"].id, qty: 1 }] });
check("RPC: anonim ditolak", !!r.error, r.error?.message);

// ---------- Super Admin view ----------
await go(sa, "/barber/transaksi");
const sm = await sa.textContent("main");
check("SA: tab Semua Transaksi tampil", (await sa.getByRole("link", { name: "Semua Transaksi" }).count()) === 1);
check(`SA: rekap hari ini ${fmt(645000 + real.total)} dengan total komisi ${fmt(200875 + real.commission)}`, sm.includes(fmt(645000 + real.total)) && sm.includes(fmt(200875 + real.commission)), "");
const links = sa.getByRole("link", { name: "Lihat bukti bayar" });
check(`SA: ${1 + real.proofs} tautan bukti bayar (UJI + asli)`, (await links.count()) === 1 + real.proofs);
const link = sa.locator("main li", { hasText: "UJI Override" }).getByRole("link", { name: "Lihat bukti bayar" });
const href = await link.getAttribute("href");
const res = await fetch(href);
check("SA: signed URL bukti bisa dibuka (image/webp)", res.ok && res.headers.get("content-type") === "image/webp", `${res.status} ${res.headers.get("content-type")}`);
const ovCard = sa.locator("main li", { hasText: "UJI Override" });
check("SA: tombol koreksi (Ubah item, Hapus) tampil di kartu transaksi", (await ovCard.getByRole("button", { name: /^Ubah item transaksi/ }).count()) === 1 && (await ovCard.getByRole("button", { name: /^Hapus transaksi/ }).count()) === 1);
await sa.getByRole("link", { name: "Hari sebelumnya" }).click(); await sa.waitForLoadState("networkidle");
check("SA: hari sebelumnya menampilkan transaksi kemarin", (await sa.textContent("main")).includes("UJI Persen") && (await sa.textContent("main")).includes("Rp 60.000"));

// deactivate test accounts
await go(sa, "/pengaturan/akun");
for (const k of ["kasir", "kost"]) {
  await card(sa, creds[k].email).getByRole("button", { name: "Nonaktifkan", exact: true }).click(); await submit(sa);
  check(`akun uji ${k} dinonaktifkan lagi`, (await card(sa, creds[k].email).textContent()).includes("Aktifkan"));
}
await browser.close();

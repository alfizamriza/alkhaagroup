import { BASE, SA, creds, check, pathOf, launchBrowser, dialogGone, waitText } from "../lib.mjs";
import { rlsChecks } from "./rls-checks.mjs";


const browser = await launchBrowser();
async function login(c) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(BASE + "/login");
  await p.fill("#email", c.email); await p.fill("#password", c.password);
  await p.click("button[type=submit]"); await p.waitForLoadState("networkidle");
  return p;
}
async function go(p, path) { await p.goto(BASE + path); await p.waitForLoadState("networkidle"); return pathOf(p); }
const card = (p, text) => p.locator("article", { hasText: text });
async function has(p, text, extra, timeout = 8000) {
  try {
    let loc = p.locator("article", { hasText: text });
    if (extra) loc = loc.filter({ hasText: extra });
    await loc.first().waitFor({ timeout });
    return true;
  } catch { return false; }
}
async function submit(p) {
  await p.locator("dialog[open] button[type=submit]").click();
  // Wait until the pending label ("…") is gone, i.e. the server action finished.
  await p.waitForFunction(() => { const b = document.querySelector("dialog[open] button[type=submit]"); return !b || !b.textContent.includes("…"); }, null, { timeout: 15000 });
  await p.waitForLoadState("networkidle");
  await p.waitForTimeout(500);
}
async function dialogText(p) { return (await p.locator("dialog[open]").textContent()) ?? ""; }

const sa = await login(SA);

// ---------- hub ----------
check("hub /pengaturan tampil", (await go(sa, "/pengaturan")) === "/pengaturan" && (await sa.textContent("h1"))?.trim() === "Pengaturan");
for (const label of ["Akun", "Metode Pembayaran", "Kategori Pengeluaran", "Kamar", "Tipe Kamar", "Fasilitas"]) {
  check(`hub punya tautan ${label}`, (await sa.getByRole("link", { name: new RegExp(`^${label}`) }).count()) > 0);
}

// ---------- payment methods ----------
await go(sa, "/pengaturan/metode-pembayaran");
check("metode bayar: data awal tampil", await has(sa, "Tunai") && await has(sa, "QRIS"));
await sa.getByRole("button", { name: "Tambah Metode" }).click();
await submit(sa);
check("metode bayar: nama kosong ditolak server", (await dialogText(sa)).includes("wajib diisi"));
await sa.fill("#f-name", "QRIS"); await submit(sa);
check("metode bayar: nama ganda ditolak", (await dialogText(sa)).includes("sudah dipakai"));
await sa.fill("#f-name", "UJI Metode"); await submit(sa);
check("metode bayar: tambah", await has(sa, "UJI Metode"));
await card(sa, "UJI Metode").getByRole("button", { name: "Ubah" }).click();
await sa.fill("#f-name", "UJI Metode 2"); await submit(sa);
check("metode bayar: ubah nama", await has(sa, "UJI Metode 2"));
await card(sa, "UJI Metode 2").getByRole("button", { name: "Nonaktifkan", exact: true }).click(); await submit(sa);
check("metode bayar: nonaktifkan", await has(sa, "UJI Metode 2", "Aktifkan"));
await card(sa, "UJI Metode 2").getByRole("button", { name: "Aktifkan", exact: true }).click(); await submit(sa);
check("metode bayar: aktifkan lagi", await has(sa, "UJI Metode 2", "Nonaktifkan"));

// ---------- expense categories ----------
await go(sa, "/pengaturan/kategori-pengeluaran");
check("kategori: data awal tampil", await has(sa, "Listrik") && await has(sa, "Belanja Bahan"));
await sa.getByRole("button", { name: "Barber", exact: true }).click();
check("kategori: filter Barber menyembunyikan kategori kost", (await card(sa, "Kebersihan").count()) === 0 && await has(sa, "Belanja Bahan"));
await sa.getByRole("button", { name: "Semua", exact: true }).click();
await sa.getByRole("button", { name: "Tambah Kategori" }).click();
await sa.selectOption("#f-business", "kost"); await sa.fill("#f-name", "Listrik"); await submit(sa);
check("kategori: nama ganda per usaha ditolak", (await dialogText(sa)).includes("sudah dipakai"));
await sa.selectOption("#f-business", "barber"); await sa.fill("#f-name", "UJI Kategori"); await submit(sa);
check("kategori: tambah (barber)", await has(sa, "UJI Kategori", "Barber"));
await card(sa, "UJI Kategori").getByRole("button", { name: "Nonaktifkan", exact: true }).click(); await submit(sa);
check("kategori: nonaktifkan", await has(sa, "UJI Kategori", "Aktifkan"));

// ---------- facilities ----------
await go(sa, "/pengaturan/fasilitas");
check("fasilitas: data awal tampil", await has(sa, "Kasur") && await has(sa, "WiFi"));
await sa.getByRole("button", { name: "Tambah Fasilitas" }).click();
await sa.fill("#f-name", "UJI Fasilitas"); await submit(sa);
check("fasilitas: tambah", await has(sa, "UJI Fasilitas"));

// ---------- room types ----------
await go(sa, "/pengaturan/tipe-kamar");
await sa.getByRole("button", { name: "Tambah Tipe" }).click();
await sa.fill("#f-name", "UJI Tipe"); await sa.fill("#f-base_price", "0"); await submit(sa);
check("tipe kamar: harga 0 ditolak", (await dialogText(sa)).includes("lebih dari 0"));
await sa.fill("#f-base_price", "1250000");
check("tipe kamar: input harga terformat", (await sa.inputValue("#f-base_price")) === "1.250.000", await sa.inputValue("#f-base_price"));
await submit(sa);
check("tipe kamar: tambah", await has(sa, "UJI Tipe", "Rp 1.250.000"));

// ---------- rooms ----------
await go(sa, "/pengaturan/kamar");
check("kamar: halaman tampil", (await sa.textContent("h1"))?.trim() === "Kamar");
await sa.getByRole("button", { name: "Tambah Kamar" }).click();
await sa.fill("#r-room_number", "U1");
await sa.fill("#r-floor", "1");
await sa.selectOption("#r-room_type_id", { label: "UJI Tipe" });
check("kamar: pilih tipe mengisi harga", (await sa.inputValue("#r-price")) === "1.250.000", await sa.inputValue("#r-price"));
await sa.locator("dialog[open] label", { hasText: "Kasur" }).click();
await sa.locator("dialog[open] label", { hasText: "UJI Fasilitas" }).click();
await submit(sa);
check("kamar: tambah U1 lantai 1", await has(sa, "Kamar U1", "Lantai 1"));
check("kamar: fasilitas tampil di kartu", await has(sa, "Kamar U1", "UJI Fasilitas"));

await sa.getByRole("button", { name: "Tambah Kamar" }).click();
await sa.fill("#r-room_number", "U1"); await sa.fill("#r-floor", "2"); await sa.fill("#r-price", "900000"); await submit(sa);
check("kamar: nomor ganda ditolak", (await dialogText(sa)).includes("sudah dipakai"));
await sa.fill("#r-room_number", "U2"); await sa.selectOption("#r-price_period", "tahunan"); await submit(sa);
check("kamar: tambah U2 lantai 2 per tahun", await has(sa, "Kamar U2", "/thn"));
check("kamar: dikelompokkan per lantai", (await sa.getByRole("heading", { name: "Lantai 2" }).count()) === 1);

await card(sa, "Kamar U1").getByRole("button", { name: "Ubah" }).click();
await sa.selectOption("#r-status", "perbaikan");
await sa.locator("dialog[open] label", { hasText: "UJI Fasilitas" }).click(); // uncheck
await submit(sa);
check("kamar: ubah status perbaikan", await has(sa, "Kamar U1", "Perbaikan"));
check("kamar: fasilitas dilepas", !(await card(sa, "Kamar U1").textContent()).includes("UJI Fasilitas"));
await card(sa, "Kamar U2").getByRole("button", { name: "Nonaktifkan", exact: true }).click(); await submit(sa);
check("kamar: nonaktifkan U2 (pindah ke filter Nonaktif)", (await card(sa, "Kamar U2").count()) === 0);
await sa.getByRole("button", { name: "Nonaktif", exact: true }).click();
check("kamar: U2 ada di filter Nonaktif", await has(sa, "Kamar U2"));

// ---------- photos ----------
await go(sa, "/pengaturan/kamar");
await Promise.all([sa.waitForURL(/\/pengaturan\/kamar\/[0-9a-f-]{36}$/), card(sa, "Kamar U1").getByRole("link", { name: /Foto/ }).click()]);
await sa.waitForLoadState("networkidle");
check("detail kamar tampil", (await sa.textContent("h1"))?.trim() === "Kamar U1");
const png = Buffer.from((await sa.evaluate(() => { const c = document.createElement("canvas"); c.width = 640; c.height = 480; const g = c.getContext("2d"); g.fillStyle = "#c8f03c"; g.fillRect(0, 0, 640, 480); g.fillStyle = "#111"; g.font = "bold 60px sans-serif"; g.fillText("UJI KAMAR", 150, 260); return c.toDataURL("image/png"); })).split(",")[1], "base64");
await sa.setInputFiles('input[type=file]', { name: "uji.png", mimeType: "image/png", buffer: png });
let uploaded = false;
try { await sa.locator("li img").first().waitFor({ timeout: 15000 }); uploaded = true; } catch {}
check("foto: unggah tampil", uploaded);
const src = uploaded ? await sa.locator("li img").first().getAttribute("src") : "";
check("foto: disajikan lewat next/image dari gallery", !!src && decodeURIComponent(src).includes("/storage/v1/object/public/gallery/kost/rooms/"));
await sa.setInputFiles('input[type=file]', { name: "bukan-foto.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
await waitText(sa, "[role=alert]", "format harus JPG");
check("foto: file bukan gambar ditolak", ((await sa.textContent("[role=alert]")) ?? "").includes("format harus JPG"));
await sa.locator("li button[aria-label^='Hapus foto']").first().click();
await sa.locator("dialog[open]").getByRole("button", { name: "Hapus" }).click();
await dialogGone(sa);
await sa.waitForFunction(() => document.querySelectorAll("li img").length === 0, null, { timeout: 10000 }).catch(() => {});
const alertText = (await sa.locator("[role=alert]").allTextContents()).join(" ");
const photoCount = await sa.locator("li img").count();
console.log(`info  hapus foto → foto tersisa: ${photoCount}; pesan: ${alertText || "-"}`);
check("foto: hapus (butuh policy SELECT gallery)", photoCount === 0, alertText);

// ---------- role checks ----------
// Reactivate test accounts through the UI (Super Admin), so logs name the actor.
await go(sa, "/pengaturan/akun");
for (const k of ["kasir", "kost"]) {
  const b = card(sa, creds[k].email).getByRole("button", { name: "Aktifkan", exact: true });
  if (await b.count()) { await b.click(); await submit(sa); }
}
const paths = ["/pengaturan", "/pengaturan/metode-pembayaran", "/pengaturan/kategori-pengeluaran", "/pengaturan/tipe-kamar", "/pengaturan/fasilitas", "/pengaturan/kamar"];
const ks = await login(creds.kasir);
for (const p of paths) check(`kasir ditolak ${p}`, (await go(ks, p)) === "/barber/kasir", pathOf(ks));
const kt = await login(creds.kost);
for (const p of paths) check(`admin kost ditolak ${p}`, (await go(kt, p)) === "/kost", pathOf(kt));

await rlsChecks(creds);

// Deactivate test accounts again.
await go(sa, "/pengaturan/akun");
for (const k of ["kasir", "kost"]) {
  await card(sa, creds[k].email).getByRole("button", { name: "Nonaktifkan", exact: true }).click(); await submit(sa);
  check(`akun uji ${k} dinonaktifkan lagi`, await has(sa, creds[k].email, "Aktifkan"));
}

await browser.close();

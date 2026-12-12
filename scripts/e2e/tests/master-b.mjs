import { BASE, SA, creds, check, pathOf, db, launchBrowser, anon as anonClient, dialogGone } from "../lib.mjs";

const sdb = await db(SA);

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
  try { let l = p.locator("article", { hasText: text }); if (extra) l = l.filter({ hasText: extra }); await l.first().waitFor({ timeout }); return true; } catch { return false; }
}
async function submit(p) {
  await p.locator("dialog[open] button[type=submit]").click();
  await p.waitForFunction(() => { const b = document.querySelector("dialog[open] button[type=submit]"); return !b || !b.textContent.includes("…"); }, null, { timeout: 15000 });
  await p.waitForLoadState("networkidle"); await p.waitForTimeout(500);
}
const dialogText = async (p) => (await p.locator("dialog[open]").textContent().catch(() => "")) ?? "";
const dialogOpen = async (p) => (await p.locator("dialog[open]").count()) > 0;

const sa = await login(SA);

// ---------- hub ----------
await go(sa, "/pengaturan");
for (const l of ["Layanan", "Kategori Layanan", "Tukang Cukur", "Stok Bahan", "Pengaturan Booking"])
  check(`hub punya tautan ${l}`, (await sa.getByRole("link", { name: new RegExp(`^${l}`) }).count()) > 0);

// ---------- service categories ----------
await go(sa, "/pengaturan/kategori-layanan");
check("kategori layanan: data awal TRJ tampil", await has(sa, "Haircut") && await has(sa, "Combo Deals"));
await sa.getByRole("button", { name: "Tambah Kategori" }).click().catch(async () => sa.getByRole("button", { name: /^Tambah/ }).first().click());
await submit(sa);
check("kategori layanan: nama kosong ditolak", (await dialogText(sa)).includes("wajib diisi"));
await sa.fill("#f-name", "UJI Kategori"); await sa.fill("#f-sort_order", "99"); await submit(sa);
check("kategori layanan: tambah UJI Kategori", await has(sa, "UJI Kategori"));
await card(sa, "Haircut").first().getByRole("button", { name: "Hapus", exact: true }).click(); await submit(sa);
check("kategori layanan: hapus Haircut ditolak (masih punya layanan)", (await dialogText(sa)).includes("masih punya"), (await dialogText(sa)).slice(0, 120));
await sa.keyboard.press("Escape");

// ---------- services ----------
await go(sa, "/pengaturan/layanan");
check("layanan: katalog tampil", await has(sa, "TRJ Cut"));
await sa.getByRole("button", { name: /^Tambah Layanan/ }).click();
const catId = (await sdb.from("service_categories").select("id").eq("name", "UJI Kategori").single()).data.id;
await sa.selectOption("#f-category_id", catId); await sa.fill("#f-name", "UJI Layanan"); await submit(sa);
check("layanan: harga kosong ditolak", (await dialogText(sa)).includes("Harga"), (await dialogText(sa)).slice(0, 100));
await sa.fill("#f-price", "50000"); await sa.fill("#f-description", "Cuci, Pijat");
await sa.check("#f-is_flexible_price"); await sa.check("#f-is_addon"); await submit(sa);
check("layanan: tambah dengan harga fleksibel + add-on", await has(sa, "UJI Layanan", "Harga fleksibel") && await has(sa, "UJI Layanan", "Add-on") && await has(sa, "UJI Layanan", "mulai Rp 50.000"));
const svc = (await sdb.from("services").select("price, is_flexible_price, is_addon, description").eq("name", "UJI Layanan").single()).data;
check("layanan: tersimpan di DB sebagai numeric", Number(svc.price) === 50000 && svc.is_flexible_price && svc.is_addon && svc.description === "Cuci, Pijat", JSON.stringify(svc));
await card(sa, "UJI Layanan").getByRole("button", { name: "Nonaktifkan", exact: true }).click(); await submit(sa);
await sa.getByRole("radio", { name: "Nonaktif" }).click().catch(() => sa.getByRole("button", { name: "Nonaktif", exact: true }).click());
check("layanan: nonaktifkan", await has(sa, "UJI Layanan", "Aktifkan"));

await go(sa, "/pengaturan/kategori-layanan");
await card(sa, "UJI Kategori").getByRole("button", { name: "Hapus", exact: true }).click(); await submit(sa);
check("kategori layanan: hapus UJI Kategori ditolak saat ada layanan", (await dialogText(sa)).includes("masih punya 1 layanan"));
await sa.keyboard.press("Escape");

// ---------- barbers ----------
await go(sa, "/pengaturan/tukang-cukur");
await sa.getByRole("button", { name: /^Tambah Tukang Cukur/ }).click();
await sa.fill("#b-name", "UJI Barber"); await sa.fill("#b-phone", "0812 3456 7890");
await sa.selectOption("#b-commission_type", "persen"); await sa.fill("#b-commission_value", "150"); await submit(sa);
check("tukang cukur: persen > 100 ditolak", (await dialogText(sa)).includes("maksimal 100"));
await sa.fill("#b-name", "UJI Barber"); await sa.fill("#b-commission_value", "40"); await submit(sa);
check("tukang cukur: input tidak hilang setelah error, tambah berhasil", await has(sa, "UJI Barber", "40"));
const barber = (await sdb.from("barbers").select("id, commission_type, commission_value, phone").eq("name", "UJI Barber").single()).data;
check("tukang cukur: tersimpan persen 40", barber.commission_type === "persen" && Number(barber.commission_value) === 40, JSON.stringify(barber));

await Promise.all([sa.waitForURL(/tukang-cukur\/[0-9a-f-]{36}$/), card(sa, "UJI Barber").getByRole("link", { name: /Detail/ }).click()]);
await sa.waitForLoadState("networkidle");
check("detail tukang cukur tampil", (await sa.textContent("h1"))?.trim() === "UJI Barber");
const catRow = (name) => sa.locator("li").filter({ has: sa.locator("p.font-semibold", { hasText: new RegExp(`^${name}$`) }) });
const haircutText = await catRow("Haircut").textContent();
check("per kategori: Haircut ikut default 40% + contoh komisi", haircutText.includes("Ikut default") && /Contoh: .* → komisi Rp/.test(haircutText), haircutText);
await catRow("Haircut").getByRole("button", { name: "Atur" }).click();
await sa.getByLabel("Khusus untuk kategori ini").check();
await sa.selectOption("#c-commission_type", "nominal_per_layanan"); await sa.fill("#c-commission_value", "15000"); await submit(sa);
const after = await catRow("Haircut").textContent();
check("per kategori: Haircut khusus Rp 15.000 menimpa default", after.includes("Khusus") && after.includes("komisi Rp 15.000"), after);
const ov = (await sdb.from("barber_category_commissions").select("commission_type, commission_value").eq("barber_id", barber.id)).data;
check("per kategori: baris barber_category_commissions tersimpan", ov.length === 1 && ov[0].commission_type === "nominal_per_layanan" && Number(ov[0].commission_value) === 15000, JSON.stringify(ov));
await catRow("Haircut").getByRole("button", { name: "Atur" }).click();
await sa.getByLabel(/^Ikut default/).check(); await submit(sa);
const ov2 = (await sdb.from("barber_category_commissions").select("barber_id").eq("barber_id", barber.id)).data;
check("per kategori: kembali ikut default menghapus baris", ov2.length === 0 && (await catRow("Haircut").textContent()).includes("Ikut default"));

// photo
const pngDataUrl = await sa.evaluate(() => { const c = document.createElement("canvas"); c.width = 800; c.height = 800; const g = c.getContext("2d"); g.fillStyle = "#c8f03c"; g.fillRect(0, 0, 800, 800); g.fillStyle = "#111"; g.font = "bold 120px sans-serif"; g.fillText("UJI", 280, 440); return c.toDataURL("image/png"); });
await sa.setInputFiles("input[type=file]", { name: "uji.png", mimeType: "image/png", buffer: Buffer.from(pngDataUrl.split(",")[1], "base64") });
let up = false; try { await sa.locator("li img").first().waitFor({ timeout: 15000 }); up = true; } catch {}
check("foto: unggah tampil", up, up ? "" : (await sa.locator("[role=alert]").allTextContents()).join(" "));
const pp = (await sdb.from("barbers").select("photo_path").eq("id", barber.id).single()).data.photo_path;
check("foto: barbers.photo_path terisi path gallery", typeof pp === "string" && pp.startsWith("barber/barbers/"), String(pp));
check("foto: tombol jadi 'Foto penuh' (maks 1)", (await sa.getByText("Foto penuh").count()) > 0);
await go(sa, "/pengaturan/tukang-cukur");
check("foto: tampil di kartu daftar", ((await card(sa, "UJI Barber").locator("img").first().getAttribute("src").catch(() => "")) ?? "").length > 0);
await go(sa, `/pengaturan/tukang-cukur/${barber.id}`);
await sa.locator("li button[aria-label^='Hapus foto']").first().click();
await sa.locator("dialog[open]").getByRole("button", { name: "Hapus" }).click();
await dialogGone(sa);
// The list re-renders after the dialog closes: wait for the photo to leave the page too.
await sa.waitForFunction((sel) => document.querySelectorAll(sel).length === 0, "li img", { timeout: 10000 }).catch(() => {});
const pp2 = (await sdb.from("barbers").select("photo_path").eq("id", barber.id).single()).data.photo_path;
const mf = (await sdb.from("media_files").select("id").eq("ref_table", "barbers").eq("ref_id", barber.id)).data;
check("foto: hapus mengosongkan photo_path dan media_files", pp2 === null && mf.length === 0 && (await sa.locator("li img").count()) === 0, `photo_path=${pp2} media=${mf.length}`);

// ---------- stock ----------
const qtyOf = async () => Number((await sdb.from("stock_items").select("quantity").eq("name", "UJI Pomade").single()).data.quantity);
await go(sa, "/pengaturan/stok");
check("stok: halaman kosong tampil", (await sa.getByText("Belum ada item stok").count()) > 0);
await sa.getByRole("button", { name: /^Tambah Item/ }).click();
await sa.fill("#s-name", "UJI Pomade"); await sa.fill("#s-unit", "pcs"); await sa.fill("#s-min_quantity", "5"); await sa.fill("#s-initial_qty", "3"); await submit(sa);
check("stok: tambah item dengan stok awal 3", await has(sa, "UJI Pomade", "3 pcs") && (await qtyOf()) === 3);
check("stok: muncul di daftar Stok menipis (v_low_stock)", (await sa.locator("section, div").filter({ hasText: /^Stok menipis/ }).getByText("UJI Pomade").count()) > 0 || (await sa.getByText("3 / min 5 pcs").count()) > 0);
const mv = async (btn, qty, notes) => {
  await card(sa, "UJI Pomade").getByRole("button", { name: btn, exact: true }).click();
  await sa.fill("#m-qty", qty); if (notes !== undefined) await sa.fill("#m-notes", notes); await submit(sa);
};
await mv("Masuk", "10");
check("stok: masuk 10 → 13", (await qtyOf()) === 13);
await mv("Keluar", "20");
check("stok: keluar melebihi stok ditolak server", (await dialogText(sa)).includes("Melebihi stok. Sisa 13 pcs"), (await dialogText(sa)).slice(0, 120));
await sa.fill("#m-qty", "2,5"); await submit(sa);
check("stok: keluar 2,5 → 10,5", (await qtyOf()) === 10.5 && !(await dialogOpen(sa)));
await mv("Koreksi", "9", "");
check("stok: koreksi tanpa alasan ditolak", (await dialogText(sa)).includes("Alasan koreksi wajib"));
await sa.fill("#m-qty", "10,5"); await sa.fill("#m-notes", "cek"); await submit(sa);
check("stok: koreksi sama dengan stok ditolak", (await dialogText(sa)).includes("Sama dengan stok sekarang"));
await sa.fill("#m-qty", "9"); await sa.fill("#m-notes", "UJI hitung ulang"); await submit(sa);
const lastMv = (await sdb.from("stock_movements").select("movement_type, qty, notes").order("created_at", { ascending: false }).limit(1)).data[0];
check("stok: koreksi ke 9 → selisih -1,5 dihitung server", (await qtyOf()) === 9 && lastMv.movement_type === "koreksi" && Number(lastMv.qty) === -1.5, JSON.stringify(lastMv));
await card(sa, "UJI Pomade").getByRole("button", { name: "Ubah", exact: true }).click();
await sa.fill("#s-min_quantity", "2"); await submit(sa);
check("stok: ubah minimum tidak mengubah quantity, keluar dari menipis", (await qtyOf()) === 9 && (await sa.getByText("9 / min").count()) === 0);
await card(sa, "UJI Pomade").getByRole("button", { name: "Riwayat", exact: true }).click();
await sa.locator("dialog[open] li").nth(3).waitFor({ timeout: 8000 }).catch(() => {});
const hist = await dialogText(sa);
check("stok: riwayat 4 pergerakan (awal, masuk, keluar, koreksi)", (await sa.locator("dialog[open] li").count()) === 4 && hist.includes("-1,5 pcs") && hist.includes("Stok awal"), hist.slice(0, 200));
await sa.keyboard.press("Escape");
await card(sa, "UJI Pomade").getByRole("button", { name: "Nonaktifkan", exact: true }).click(); await submit(sa);
check("stok: nonaktifkan (tombol pergerakan hilang)", await has(sa, "UJI Pomade", "Nonaktif") && (await card(sa, "UJI Pomade").getByRole("button", { name: "Masuk", exact: true }).count()) === 0);

// ---------- booking settings ----------
const backup = (await sdb.from("app_settings").select("key, value").order("key")).data; // restored by the test and by cleanup.mjs
await go(sa, "/pengaturan/booking");
check("booking: nilai sekarang tampil", (await sa.inputValue("#b-open_time")) === "10:00" && (await sa.inputValue("#b-close_time")) === "22:00");
const saveBooking = async (o, c, s, d) => {
  await sa.fill("#b-open_time", o); await sa.fill("#b-close_time", c); await sa.selectOption("#b-slot_minutes", s); await sa.fill("#b-max", d);
  await sa.getByRole("button", { name: "Simpan pengaturan" }).click();
  await sa.waitForFunction(() => !document.body.textContent.includes("Menyimpan…"), null, { timeout: 15000 }); await sa.waitForTimeout(500);
};
await saveBooking("21:00", "09:00", "30", "14");
check("booking: jam tutup sebelum jam buka ditolak", (await sa.textContent("main")).includes("Jam tutup harus setelah jam buka"));
await saveBooking("10:00", "10:30", "60", "14");
check("booking: rentang lebih pendek dari slot ditolak", (await sa.textContent("main")).includes("lebih pendek dari satu slot"));
await saveBooking("10:00", "22:00", "30", "120");
check("booking: batas hari > 90 ditolak", (await sa.textContent("main")).includes("maksimal 90"));
await saveBooking("09:00", "21:00", "20", "30");
const st = Object.fromEntries((await sdb.from("app_settings").select("key, value")).data.map((r) => [r.key, r.value]));
check("booking: simpan 09:00–21:00, 20 menit, 30 hari (JSON string)", st.open_time === "09:00" && st.close_time === "21:00" && st.slot_minutes === "20" && st.booking_max_days_ahead === "30", JSON.stringify(st));
const cfg = (await anonClient().rpc("booking_config")).data;
check("booking: RPC booking_config publik membaca nilai baru", cfg?.open_time === "09:00" && cfg?.slot_minutes === 20, JSON.stringify(cfg));
await go(sa, "/pengaturan/booking");
// Back to the values read before the test (the owner may have changed them in the app).
const orig = Object.fromEntries(backup.map((r) => [r.key, String(r.value)]));
await saveBooking(orig.open_time ?? "10:00", orig.close_time ?? "22:00", orig.slot_minutes ?? "30", orig.booking_max_days_ahead ?? "14");
const st2 = (await sdb.from("app_settings").select("key, value").order("key")).data;
check("booking: dikembalikan seperti semula", JSON.stringify(st2) === JSON.stringify(backup), JSON.stringify(st2));

// ---------- role checks ----------
await go(sa, "/pengaturan/akun");
for (const k of ["kasir", "kost"]) {
  const b = card(sa, creds[k].email).getByRole("button", { name: "Aktifkan", exact: true });
  if (await b.count()) { await b.click(); await submit(sa); }
}
const paths = ["/pengaturan/kategori-layanan", "/pengaturan/layanan", "/pengaturan/tukang-cukur", `/pengaturan/tukang-cukur/${barber.id}`, "/pengaturan/stok", "/pengaturan/booking"];
const ks = await login(creds.kasir);
for (const p of paths) check(`kasir ditolak ${p.replace(barber.id, "[id]")}`, (await go(ks, p)) === "/barber/kasir", pathOf(ks));
const kt = await login(creds.kost);
for (const p of paths) check(`admin kost ditolak ${p.replace(barber.id, "[id]")}`, (await go(kt, p)) === "/kost", pathOf(kt));

// RLS directly against the database
const itemId = (await sdb.from("stock_items").select("id").eq("name", "UJI Pomade").single()).data.id;
const kasir = await db(creds.kasir), kost = await db(creds.kost);
const denied = (r) => !!r.error || (Array.isArray(r.data) && r.data.length === 0);
const empty = async (s, t) => { const r = await s.from(t).select("*"); return !r.error && r.data.length === 0; };
for (const t of ["barbers", "barber_category_commissions", "stock_items", "stock_movements"]) {
  check(`RLS: kasir tidak bisa baca ${t}`, await empty(kasir, t));
  check(`RLS: admin kost tidak bisa baca ${t}`, await empty(kost, t));
}
check("RLS: kasir bisa baca barbers_pick (tanpa komisi)", await (async () => { const r = await kasir.from("barbers_pick").select("*"); return !r.error && r.data.some((b) => b.name === "UJI Barber") && r.data.every((b) => !("commission_value" in b)); })());
for (const [who, s] of [["kasir", kasir], ["admin kost", kost]]) {
  check(`RLS: ${who} tidak bisa tambah kategori layanan`, denied(await s.from("service_categories").insert({ name: "RLS-X" }).select()));
  check(`RLS: ${who} tidak bisa tambah layanan`, denied(await s.from("services").insert({ category_id: catId, name: "RLS-X", price: 1 }).select()));
  check(`RLS: ${who} tidak bisa ubah harga layanan`, denied(await s.from("services").update({ price: 1 }).eq("name", "TRJ Cut").select()));
  check(`RLS: ${who} tidak bisa ubah app_settings`, denied(await s.from("app_settings").update({ value: "00:00" }).eq("key", "open_time").select()));
  check(`RLS: ${who} tidak bisa tambah tukang cukur`, denied(await s.from("barbers").insert({ name: "RLS-X", commission_type: "persen", commission_value: 1 }).select()));
  check(`RLS: ${who} tidak bisa ubah komisi`, denied(await s.from("barbers").update({ commission_value: 99 }).eq("id", barber.id).select()));
  check(`RLS: ${who} tidak bisa tambah item stok`, denied(await s.from("stock_items").insert({ name: "RLS-X" }).select()));
  check(`RLS: ${who} tidak bisa catat pergerakan stok`, denied(await s.from("stock_movements").insert({ item_id: itemId, movement_type: "masuk", qty: 1 }).select()));
  check(`RLS: ${who} tidak bisa ubah quantity stok`, denied(await s.from("stock_items").update({ quantity: 999 }).eq("id", itemId).select()));
}
check("RLS: stok UJI tidak berubah oleh percobaan di atas", (await qtyOf()) === 9);
const st3 = (await sdb.from("app_settings").select("key, value").order("key")).data;
check("RLS: app_settings tidak berubah oleh percobaan di atas", JSON.stringify(st3) === JSON.stringify(backup));

await go(sa, "/pengaturan/akun");
for (const k of ["kasir", "kost"]) {
  await card(sa, creds[k].email).getByRole("button", { name: "Nonaktifkan", exact: true }).click(); await submit(sa);
  check(`akun uji ${k} dinonaktifkan lagi`, await has(sa, creds[k].email, "Aktifkan"));
}
await browser.close();

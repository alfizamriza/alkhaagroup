// Pekerjaan 2: Super Admin corrections (migration 20261210). UI as Super Admin, the database rules
// (guard_correction, correct_* functions, corrections table) and rejection of kasir, admin kost, anon.
// Every correction reason starts with "UJI" so cleanup.mjs can remove the corrections rows.
import { BASE, SA, creds, check, pathOf, db, launchBrowser, anon as anonClient, jkt } from "../lib.mjs";
import readExcelFile from "read-excel-file/node";

const sdb = await db(SA);
const anon = anonClient();
const today = jkt();
const tomorrow = jkt(new Date(Date.now() + 86400000));
const lastMonth15 = (() => {
  const [y, m] = today.split("-").map(Number);
  return new Date(Date.UTC(y, m - 2, 15)).toISOString().slice(0, 10);
})();
const rp = (n) => "Rp " + new Intl.NumberFormat("id-ID").format(n);
const code = (r) => r.error?.code ?? "OK";
const must = (r, label) => {
  if (r.error) throw new Error(`${label}: ${r.error.message}`);
  return r.data;
};

// ---------- setup (Super Admin; data named "UJI ...") ----------
const svc = Object.fromEntries(must(await sdb.from("services").select("id, name, price").eq("is_active", true), "services").map((s) => [s.name, s]));
const pm = Object.fromEntries(must(await sdb.from("payment_methods").select("id, name"), "pm").map((p) => [p.name, p.id]));
const barberId = must(await sdb.from("barbers").insert({ name: "UJI Koreksi", commission_type: "persen", commission_value: 40 }).select("id").single(), "barber").id;
const newTrx = async (items, extra = {}) => {
  must(await sdb.rpc("create_barber_transaction", { p_barber_id: barberId, p_payment_method_id: pm.Tunai, p_customer_name: "UJI Pelanggan", p_items: items, ...extra }), "trx");
  return must(await sdb.from("barber_transactions").select("id, total, transaction_items(id, service_name, qty, price, commission_amount)").eq("barber_id", barberId).order("created_at", { ascending: false }).limit(1).single(), "trx read");
};
const trxA = await newTrx([{ service_id: svc["TRJ Cut"].id, qty: 1 }, { service_id: svc["Hair Coloring"].id, qty: 1, price: 280000 }]);
const itemCut = trxA.transaction_items.find((i) => i.service_name === "TRJ Cut");
const itemColor = trxA.transaction_items.find((i) => i.service_name === "Hair Coloring");
check("setup: transaksi A 340.000, komisi 40% (24.000 + 112.000)", Number(trxA.total) === 340000 && Number(itemCut.commission_amount) === 24000 && Number(itemColor.commission_amount) === 112000, JSON.stringify(trxA));

const cfg = must(await anon.rpc("booking_config"), "cfg");
const bookingId = must(await anon.rpc("create_booking", { p_name: "UJI Koreksi Booking", p_phone: "081299990001", p_service: svc["TRJ Cut"].id, p_barber: barberId, p_date: tomorrow, p_time: cfg.open_time, p_notes: null }), "booking");
must(await sdb.rpc("set_booking_status", { p_booking_id: bookingId, p_status: "dikonfirmasi" }), "confirm");
const trxB = await newTrx([{ service_id: svc["TRJ Gentleman"].id, qty: 1 }], { p_booking_id: bookingId });
const bk = async () => must(await sdb.from("bookings").select("status, transaction_id").eq("id", bookingId).single(), "bk");
check("setup: booking jadi transaksi B (selesai)", (await bk()).status === "selesai" && (await bk()).transaction_id === trxB.id);
const trxC = await newTrx([{ service_id: svc["TRJ Kids"].id, qty: 1 }]);

const roomId = must(await sdb.from("rooms").insert({ room_number: "UJ41", floor: 1, sort_order: 941, price: 700000, description: "UJI" }).select("id").single(), "room").id;
const tenantId = must(await sdb.from("tenants").insert({ room_id: roomId, full_name: "UJI Koreksi Penghuni", phone: "081299990002", start_date: lastMonth15 }).select("id").single(), "tenant").id;
const inv = async (amount, start, end) =>
  must(await sdb.from("rent_invoices").insert({ tenant_id: tenantId, room_id: roomId, period_start: start, period_end: end, amount, due_date: start, notes: "UJI" }).select("id").single(), "inv").id;
const INV_A = await inv(700000, "2030-01-01", "2030-01-31"); // with payments
const INV_B = await inv(710000, "2030-02-01", "2030-02-28"); // to cancel
const INV_C = await inv(720000, "2030-03-01", "2030-03-31"); // to delete
const pay = async (amount) => must(await sdb.from("rent_payments").insert({ invoice_id: INV_A, amount, paid_at: today, payment_method_id: pm.Tunai }).select("id").single(), "pay").id;
const PAY1 = await pay(300000);
const PAY2 = await pay(100000);
const invStatus = async (id) => (await sdb.from("rent_invoices").select("status, cancelled_at").eq("id", id).single()).data;
check("setup: tagihan A sebagian (400.000 dari 700.000)", (await invStatus(INV_A)).status === "sebagian");

const ecat = must(await sdb.from("expense_categories").select("id, business, name").eq("is_active", true), "ecat");
const catB = ecat.filter((c) => c.business === "barber");
const catK = ecat.filter((c) => c.business === "kost");
const expB = must(await sdb.from("expenses").insert({ business: "barber", category_id: catB[0].id, amount: 50000, expense_date: today, description: "UJI Koreksi barber" }).select("id").single(), "expB").id;
const expK = must(await sdb.from("expenses").insert({ business: "kost", category_id: catK[0].id, amount: 75000, expense_date: lastMonth15, description: "UJI Koreksi kost" }).select("id").single(), "expK").id;

// ---------- database guard: direct changes rejected, even for Super Admin ----------
check("guard: SA hapus transaksi langsung ditolak (42501)", code(await sdb.from("barber_transactions").delete().eq("id", trxC.id).select("id")) === "42501");
check("guard: SA ubah item langsung ditolak (42501)", code(await sdb.from("transaction_items").update({ qty: 5 }).eq("id", itemCut.id).select("id")) === "42501");
check("guard: SA hapus item langsung ditolak (42501)", code(await sdb.from("transaction_items").delete().eq("id", itemCut.id).select("id")) === "42501");
check("guard: SA hapus pembayaran langsung ditolak (42501)", code(await sdb.from("rent_payments").delete().eq("id", PAY2).select("id")) === "42501");
check("guard: SA hapus tagihan langsung ditolak (42501)", code(await sdb.from("rent_invoices").delete().eq("id", INV_C).select("id")) === "42501");
check("guard: SA batalkan tagihan lewat update langsung ditolak (42501)", code(await sdb.from("rent_invoices").update({ cancelled_at: new Date().toISOString(), cancel_reason: "UJI langsung" }).eq("id", INV_C).select("id")) === "42501");
check("guard: SA ubah pengeluaran langsung ditolak (42501)", code(await sdb.from("expenses").update({ amount: 1 }).eq("id", expB).select("id")) === "42501");
check("guard: SA hapus pengeluaran langsung ditolak (42501)", code(await sdb.from("expenses").delete().eq("id", expB).select("id")) === "42501");
check("guard: SA tulis corrections langsung ditolak (42501)", code(await sdb.from("corrections").insert({ table_name: "expenses", record_id: expB, action: "hapus", business: "barber", data_date: today, reason: "UJI palsu", before: {} }).select("id")) === "42501");
check("guard: ubah catatan tagihan (bukan kolom batal) tetap boleh", !(await sdb.from("rent_invoices").update({ notes: "UJI catatan" }).eq("id", INV_C).select("id")).error);
check("fungsi: alasan < 5 karakter ditolak (22023)", code(await sdb.rpc("correct_delete_transaction", { p_id: trxC.id, p_reason: "UJI" })) === "22023");
check("fungsi: alasan kosong ditolak (22023)", code(await sdb.rpc("correct_delete_expense", { p_id: expB, p_reason: "   " })) === "22023");
check("fungsi: batalkan tagihan yang sudah ada pembayaran ditolak (22023)", code(await sdb.rpc("correct_cancel_rent_invoice", { p_id: INV_A, p_reason: "UJI coba batal" })) === "22023");
check("fungsi: hapus tagihan yang sudah ada pembayaran ditolak (22023)", code(await sdb.rpc("correct_delete_rent_invoice", { p_id: INV_A, p_reason: "UJI coba hapus" })) === "22023");
check("fungsi: kategori usaha lain ditolak (22023)", code(await sdb.rpc("correct_update_expense", { p_id: expB, p_category_id: catK[0].id, p_amount: 50000, p_expense_date: today, p_description: "x", p_reason: "UJI kategori salah" })) === "22023");
check("fungsi: tanggal masa depan ditolak (22023)", code(await sdb.rpc("correct_update_expense", { p_id: expB, p_category_id: catB[0].id, p_amount: 50000, p_expense_date: tomorrow, p_description: "x", p_reason: "UJI tanggal depan" })) === "22023");
check("fungsi: tanpa perubahan ditolak (22023)", code(await sdb.rpc("correct_update_expense", { p_id: expB, p_category_id: catB[0].id, p_amount: 50000, p_expense_date: today, p_description: "UJI Koreksi barber", p_reason: "UJI tidak berubah" })) === "22023");
check("fungsi: transaksi C dihapus lewat fungsi (alasan sah)", code(await sdb.rpc("correct_delete_transaction", { p_id: trxC.id, p_reason: "UJI hapus transaksi C" })) === "OK" && !(await sdb.from("barber_transactions").select("id").eq("id", trxC.id).maybeSingle()).data);
check("fungsi: item transaksi C ikut terhapus (cascade lolos guard)", (await sdb.from("transaction_items").select("id").eq("transaction_id", trxC.id)).data.length === 0);
const corrC = (await sdb.from("corrections").select("*").eq("record_id", trxC.id).single()).data;
check("corrections: hapus C tercatat (before berisi item, selisih -50.000, alasan)", corrC?.action === "hapus" && corrC.before.items.length === 1 && Number(corrC.amount_delta) === -50000 && corrC.reason === "UJI hapus transaksi C" && corrC.created_by === sdb.uid, JSON.stringify(corrC)?.slice(0, 200));

// ---------- browser: activate test accounts ----------
const browser = await launchBrowser();
async function login(c, viewport = { width: 1280, height: 1000 }) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true });
  const p = await ctx.newPage();
  await p.goto(BASE + "/login");
  await p.fill("#email", c.email); await p.fill("#password", c.password);
  await p.click("button[type=submit]"); await p.waitForLoadState("networkidle");
  return p;
}
async function go(p, path) { await p.goto(BASE + path); await p.waitForLoadState("networkidle"); return pathOf(p); }
async function submit(p) {
  await p.locator("dialog[open] button[type=submit]").click();
  await p.waitForFunction(() => { const b = document.querySelector("dialog[open] button[type=submit]"); return !b || !/…/.test(b.textContent); }, null, { timeout: 20000 });
  await p.waitForLoadState("networkidle"); await p.waitForTimeout(700);
}
const dialogText = async (p) => (await p.locator("dialog[open]").textContent().catch(() => "")) ?? "";
const card = (p, text) => p.locator("article", { hasText: text });
const sa = await login(SA);
await go(sa, "/pengaturan/akun");
for (const k of ["kasir", "kost"]) {
  const act = card(sa, creds[k].email).getByRole("button", { name: "Aktifkan", exact: true });
  if (await act.count()) { await act.click(); await submit(sa); }
}
const kdb = await db(creds.kost), cdb = await db(creds.kasir);

// ---------- other roles: no access at all ----------
const RPCS = [
  ["correct_delete_transaction", { p_id: trxA.id, p_reason: "UJI coba role" }],
  ["correct_update_transaction_item", { p_item_id: itemCut.id, p_qty: 3, p_price: null, p_reason: "UJI coba role" }],
  ["correct_delete_rent_payment", { p_id: PAY2, p_reason: "UJI coba role" }],
  ["correct_cancel_rent_invoice", { p_id: INV_B, p_reason: "UJI coba role" }],
  ["correct_delete_rent_invoice", { p_id: INV_C, p_reason: "UJI coba role" }],
  ["correct_update_expense", { p_id: expB, p_category_id: catB[0].id, p_amount: 1, p_expense_date: today, p_description: "", p_reason: "UJI coba role" }],
  ["correct_delete_expense", { p_id: expB, p_reason: "UJI coba role" }],
  ["correction_begin", { p_reason: "UJI coba role" }],
];
for (const [who, c] of [["kasir", cdb], ["admin kost", kdb], ["anonim", anon]]) {
  const res = await Promise.all(RPCS.map(([f, args]) => c.rpc(f, args)));
  const bad = RPCS.filter((_, i) => res[i].error?.code !== "42501").map(([f], i) => `${f}:${code(res[i])}`);
  check(`RPC: ${who} ditolak 42501 di semua fungsi koreksi`, bad.length === 0, bad.join(","));
}
for (const [who, c] of [["kasir", cdb], ["admin kost", kdb]]) {
  const r = await c.from("corrections").select("id");
  check(`RLS: ${who} tidak bisa membaca corrections`, !r.error && r.data.length === 0, r.error?.message ?? String(r.data.length));
}
check("RLS: admin kost tidak bisa hapus pembayaran langsung", (await kdb.from("rent_payments").delete().eq("id", PAY2).select("id")).data?.length !== 1 && !!(await sdb.from("rent_payments").select("id").eq("id", PAY2).maybeSingle()).data);
check("data aman setelah percobaan role lain (A utuh, pengeluaran utuh)", Number((await sdb.from("barber_transactions").select("total").eq("id", trxA.id).single()).data.total) === 340000 && Number((await sdb.from("expenses").select("amount").eq("id", expB).single()).data.amount) === 50000);

const ks = await login(creds.kasir, { width: 1024, height: 1366 });
check("kasir: /barber/transaksi dialihkan", (await go(ks, "/barber/transaksi")) === "/barber/kasir", pathOf(ks));
await go(ks, "/barber/pengeluaran");
check("kasir: pengeluaran tanpa tombol Ubah/Hapus", (await ks.getByRole("button", { name: /^(Ubah|Hapus) pengeluaran/ }).count()) === 0);
await go(ks, "/barber/kasir");
check("kasir: daftar hari ini tanpa tombol koreksi", (await ks.getByRole("button", { name: /^(Ubah item|Hapus) transaksi/ }).count()) === 0);
const ko = await login(creds.kost, { width: 390, height: 844 });
await go(ko, `/kost/penghuni/${tenantId}`);
check("admin kost: halaman penghuni tampil dengan tagihan UJI", (await ko.textContent("main")).includes(rp(700000)));
check("admin kost: tanpa tombol Batalkan/Hapus tagihan dan hapus pembayaran", (await ko.getByRole("button", { name: /Batalkan tagihan|Hapus tagihan|^Hapus pembayaran/ }).count()) === 0);
await go(ko, "/kost/pengeluaran");
check("admin kost: pengeluaran tanpa tombol Ubah/Hapus", (await ko.getByRole("button", { name: /^(Ubah|Hapus) pengeluaran/ }).count()) === 0);

// ---------- Super Admin UI: transaction item (current price + current rule) ----------
must(await sdb.from("barbers").update({ commission_value: 50 }).eq("id", barberId).select("id"), "rule change");
await go(sa, `/barber/transaksi?tanggal=${today}`);
const cardA = sa.locator("main li", { hasText: "UJI Koreksi" }).filter({ hasText: rp(340000) });
await cardA.getByRole("button", { name: /^Ubah item transaksi/ }).click();
await sa.selectOption("#ci-item", itemCut.id);
let dt = await dialogText(sa);
check("dialog item: nilai lama (jumlah, harga, komisi) tampil", dt.includes("Jumlah lama") && dt.includes(rp(60000)) && dt.includes(rp(24000)), dt.slice(0, 300));
check("dialog item: peringatan harga katalog saat ini dan aturan komisi saat ini", dt.includes("harga katalog saat ini") && dt.includes("aturan bagi hasil tukang cukur saat ini"));
await sa.fill("#ci-qty", "2");
await submit(sa);
check("dialog item: tanpa alasan ditolak", (await dialogText(sa)).includes("Alasan minimal 5 karakter"));
await sa.fill("#c-reason", "UJI salah jumlah, seharusnya 2");
await submit(sa);
let it = (await sdb.from("transaction_items").select("qty, price, commission_amount").eq("id", itemCut.id).single()).data;
let tA = (await sdb.from("barber_transactions").select("total").eq("id", trxA.id).single()).data;
check("item: qty 2, harga katalog 60.000, komisi aturan baru 50% = 60.000", it.qty === 2 && Number(it.price) === 60000 && Number(it.commission_amount) === 60000, JSON.stringify(it));
check("item: total transaksi dihitung ulang 400.000", Number(tA.total) === 400000, tA.total);
const corrItem = (await sdb.from("corrections").select("*").eq("record_id", itemCut.id).single()).data;
check("corrections: before/after item tersimpan (harga, komisi, total), selisih +60.000, komisi +36.000",
  corrItem?.before.qty === 1 && Number(corrItem.before.commission_amount) === 24000 && Number(corrItem.after.commission_amount) === 60000 &&
  Number(corrItem.before.transaction_total) === 340000 && Number(corrItem.after.transaction_total) === 400000 &&
  Number(corrItem.amount_delta) === 60000 && Number(corrItem.commission_delta) === 36000 && corrItem.barber_id === barberId, JSON.stringify(corrItem)?.slice(0, 300));

// flexible price
await go(sa, `/barber/transaksi?tanggal=${today}`);
await sa.locator("main li", { hasText: "UJI Koreksi" }).filter({ hasText: rp(400000) }).getByRole("button", { name: /^Ubah item transaksi/ }).click();
await sa.selectOption("#ci-item", itemColor.id);
check("dialog item fleksibel: kolom harga baru tampil", (await sa.locator("#ci-price").count()) === 1 && (await dialogText(sa)).includes("harga fleksibel"));
await sa.fill("#ci-price", "300.000");
await sa.fill("#c-reason", "UJI harga warna 300 ribu");
await submit(sa);
it = (await sdb.from("transaction_items").select("price, commission_amount").eq("id", itemColor.id).single()).data;
tA = (await sdb.from("barber_transactions").select("total").eq("id", trxA.id).single()).data;
check("item fleksibel: harga 300.000, komisi 50% = 150.000, total 420.000", Number(it.price) === 300000 && Number(it.commission_amount) === 150000 && Number(tA.total) === 420000, `${JSON.stringify(it)} ${tA.total}`);

// delete transaction from booking
await go(sa, `/barber/transaksi?tanggal=${today}`);
await sa.locator("main li", { hasText: "UJI Koreksi" }).filter({ hasText: "TRJ Gentleman" }).getByRole("button", { name: /^Hapus transaksi/ }).click();
dt = await dialogText(sa);
check("dialog hapus: rincian item + info booking kembali Dikonfirmasi", dt.includes("TRJ Gentleman") && dt.includes("booking kembali berstatus Dikonfirmasi"));
await sa.fill("#c-reason", "UJI transaksi dobel");
await submit(sa);
const b2 = await bk();
check("hapus B: transaksi terhapus", !(await sdb.from("barber_transactions").select("id").eq("id", trxB.id).maybeSingle()).data);
check("hapus B: booking kembali dikonfirmasi tanpa transaction_id", b2.status === "dikonfirmasi" && b2.transaction_id === null, JSON.stringify(b2));
check("hapus B: kartu hilang dari daftar", (await sa.locator("main li", { hasText: "UJI Koreksi" }).filter({ hasText: "TRJ Gentleman" }).count()) === 0);

// ---------- Super Admin UI: rent payments and invoices (tenant page) ----------
await go(sa, `/kost/penghuni/${tenantId}`);
await sa.getByRole("button", { name: /^Hapus pembayaran Rp 100\.000/ }).click();
await sa.fill("#c-reason", "UJI pembayaran salah catat");
await submit(sa);
check("hapus pembayaran: baris hilang, tagihan A tetap sebagian (300.000)", !(await sdb.from("rent_payments").select("id").eq("id", PAY2).maybeSingle()).data && (await invStatus(INV_A)).status === "sebagian");
await sa.getByRole("button", { name: /^Hapus pembayaran Rp 300\.000/ }).click();
await sa.fill("#c-reason", "UJI pembayaran kedua salah");
await submit(sa);
check("hapus pembayaran terakhir: tagihan A kembali belum_bayar (trigger)", (await invStatus(INV_A)).status === "belum_bayar");
const corrPay = (await sdb.from("corrections").select("before, after, amount_delta").eq("record_id", PAY1).single()).data;
check("corrections: pembayaran (before berisi jumlah, status sebelum/sesudah)", Number(corrPay?.before.amount) === 300000 && corrPay.before.invoice_status === "sebagian" && corrPay.after.invoice_status === "belum_bayar" && Number(corrPay.amount_delta) === -300000, JSON.stringify(corrPay));

const invCard = (amount) => sa.locator("main li", { hasText: rp(amount) }).filter({ has: sa.getByRole("button", { name: "Batalkan tagihan" }) });
await invCard(710000).getByRole("button", { name: "Batalkan tagihan" }).click();
check("dialog batal: penjelasan tidak dibuat ulang", (await dialogText(sa)).includes("tidak dibuat ulang"));
await sa.fill("#c-reason", "UJI tagihan salah periode");
await submit(sa);
const b = await invStatus(INV_B);
check("batalkan B: cancelled_at terisi, baris tetap ada", !!b?.cancelled_at);
check("batalkan B: tidak tampil lagi di daftar tagihan", (await sa.locator("main li", { hasText: rp(710000) }).count()) === 0);
check("batalkan B: tidak ada di v_rent_invoices", (await sdb.from("v_rent_invoices").select("id").eq("id", INV_B)).data.length === 0);
const payCancelled = await sdb.from("rent_payments").insert({ invoice_id: INV_B, amount: 1000, paid_at: today, payment_method_id: pm.Tunai }).select("id");
check("batalkan B: pembayaran ke tagihan batal ditolak", !!payCancelled.error && payCancelled.error.message.includes("dibatalkan"), payCancelled.error?.message);
check("batalkan B: batal kedua kali ditolak", code(await sdb.rpc("correct_cancel_rent_invoice", { p_id: INV_B, p_reason: "UJI batal lagi" })) === "22023");

await invCard(720000).getByRole("button", { name: "Hapus tagihan" }).click();
check("dialog hapus tagihan: peringatan bisa dibuat ulang", (await dialogText(sa)).includes("akan dibuat lagi"));
await sa.fill("#c-reason", "UJI tagihan salah buat");
await submit(sa);
check("hapus C: tagihan terhapus", !(await sdb.from("rent_invoices").select("id").eq("id", INV_C).maybeSingle()).data);

// ---------- Super Admin UI: expenses ----------
await go(sa, "/barber/pengeluaran");
await sa.getByRole("button", { name: /^Ubah pengeluaran .*Rp 50\.000/ }).click();
await sa.fill("#x-amount", "55.000");
await sa.fill("#x-reason", "UJI nota ternyata 55 ribu");
await submit(sa);
const eB = (await sdb.from("expenses").select("amount").eq("id", expB).single()).data;
check("ubah pengeluaran barber: 55.000", Number(eB.amount) === 55000, eB.amount);
const ym = lastMonth15.slice(0, 7);
await go(sa, `/kost/pengeluaran?bulan=${ym}`);
await sa.getByRole("button", { name: /^Ubah pengeluaran .*Rp 75\.000/ }).click();
dt = await dialogText(sa);
const monthName = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ym}-01T00:00:00Z`));
check("dialog pengeluaran bulan lalu: peringatan laporan bulan lalu berubah", dt.includes("bulan yang sudah lewat") && dt.includes(monthName) && dt.includes("tidak ikut berubah"), dt.slice(0, 300));
await sa.keyboard.press("Escape");
await sa.getByRole("button", { name: /^Hapus pengeluaran .*Rp 75\.000/ }).click();
await sa.fill("#c-reason", "UJI pengeluaran dobel");
await submit(sa);
check("hapus pengeluaran kost bulan lalu: terhapus", !(await sdb.from("expenses").select("id").eq("id", expK).maybeSingle()).data);

// ---------- reports: corrections are listed ----------
await go(sa, `/laporan?periode=bulan-ini&usaha=semua`);
const lap = await sa.locator("table[aria-label='Koreksi pada periode ini']").textContent().catch(() => "");
check("laporan bulan ini: koreksi tampil dengan alasan (item, hapus B, pembayaran, pengeluaran)",
  ["UJI salah jumlah, seharusnya 2", "UJI transaksi dobel", "UJI pembayaran salah catat", "UJI nota ternyata 55 ribu"].every((r) => lap.includes(r)), lap.slice(0, 300));
check("laporan bulan ini: selisih tampil (+60.000 item, -Rp untuk hapus)", lap.includes(rp(60000)) && lap.includes("-Rp "), lap.slice(0, 300));
await go(sa, `/laporan?periode=bulan-lalu&usaha=kost`);
const lapLalu = await sa.locator("table[aria-label='Koreksi pada periode ini']").textContent().catch(() => "");
check("laporan bulan lalu (kost): hapus pengeluaran bulan lalu tercatat", lapLalu.includes("UJI pengeluaran dobel"), lapLalu.slice(0, 200));
await go(sa, `/laporan?periode=bulan-lalu&usaha=barber`);
check("laporan bulan lalu (barber): koreksi kost tidak ikut", !((await sa.textContent("main")) ?? "").includes("UJI pengeluaran dobel"));

const q = `periode=bulan-ini&usaha=semua`;
let res = await sa.request.get(`${BASE}/api/laporan/pdf?${q}`);
let body = (await res.body()).toString("latin1");
check("PDF laporan: bagian Koreksi pada periode ini + alasan", res.ok() && body.includes("Koreksi pada periode ini") && body.includes("UJI transaksi dobel"));
res = await sa.request.get(`${BASE}/api/laporan/slip?${q}&barber=${barberId}`);
body = (await res.body()).toString("latin1");
check("slip gaji UJI Koreksi: catatan koreksi (item + hapus B)", res.ok() && body.includes("Koreksi pada periode ini") && body.includes("UJI salah jumlah, seharusnya 2"));
res = await sa.request.get(`${BASE}/api/laporan/excel?${q}`);
const xs = res.ok() ? await readExcelFile(await res.body()) : [];
const kor = JSON.stringify(xs.find((x) => x.sheet === "Koreksi")?.data ?? []);
check("Excel laporan: sheet Koreksi berisi alasan", kor.includes("UJI transaksi dobel") && kor.includes("UJI nota ternyata 55 ribu"), kor.slice(0, 200));

// ---------- activity log ----------
await go(sa, "/pengaturan/log-aktivitas?tabel=corrections");
const logText = await sa.textContent("main");
check("log aktivitas: filter Koreksi menampilkan alasan", logText.includes("UJI tagihan salah periode") && logText.includes("alasan:"));
const logDel = (await sdb.from("activity_logs").select("id").eq("table_name", "barber_transactions").eq("action", "DELETE").eq("record_id", trxB.id)).data;
check("log aktivitas: hapus transaksi B tercatat", logDel.length === 1);
check("corrections: Super Admin tidak bisa menghapus koreksi", code(await sdb.from("corrections").delete().eq("record_id", trxB.id).select("id")) === "42501");
check("corrections: Super Admin tidak bisa mengubah koreksi", code(await sdb.from("corrections").update({ reason: "UJI ubah alasan" }).eq("record_id", trxB.id).select("id")) === "42501");

// ---------- deactivate test accounts ----------
await go(sa, "/pengaturan/akun");
for (const k of ["kasir", "kost"]) {
  await card(sa, creds[k].email).getByRole("button", { name: "Nonaktifkan", exact: true }).click(); await submit(sa);
  check(`akun uji ${k} dinonaktifkan lagi`, (await card(sa, creds[k].email).textContent()).includes("Aktifkan"));
}
await browser.close();

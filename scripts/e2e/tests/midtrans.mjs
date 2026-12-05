// QRIS Midtrans (migrations 20261212 + 20261213) against the local stub (midtrans-stub.mjs).
// run-all.mjs starts the app with MIDTRANS_API_BASE_URL pointing at the stub and fake keys; this
// test starts the stub itself. Covers: webhook signature, idempotency, amount mismatch, settlement
// never downgraded, finalize once per order (also in parallel), other people's orders rejected,
// RLS on midtrans_payments, the rent_payments guard, countdown, booking kept after reopening the QR,
// pending limit, cancel, expire, Midtrans down. Test data is named "UJI ..." (cleanup.mjs).
import { createHash } from "node:crypto";
import { BASE, SA, creds, check, pathOf, db, launchBrowser, anon as anonClient, jkt, waitText, dialogGone, out } from "../lib.mjs";
import { startMidtransStub, STUB_URL, STUB_SIGNATURE_KEY } from "../midtrans-stub.mjs";

const stub = await startMidtransStub();
const sdb = await db(SA);
const anon = anonClient();
const today = jkt();
const tomorrow = jkt(new Date(Date.now() + 86400000));
const code = (r) => r.error?.code ?? "OK";
const must = (r, label) => {
  if (r.error) throw new Error(`${label}: ${r.error.message}`);
  return r.data;
};
const stubSet = (body) => fetch(`${STUB_URL}/__set`, { method: "POST", body: JSON.stringify(body) }).then((r) => r.json());
const stubMode = (mode) => fetch(`${STUB_URL}/__mode`, { method: "POST", body: JSON.stringify({ mode }) });
const sign = (o, sc, amt, secret = STUB_SIGNATURE_KEY) => createHash("sha512").update(`${o}${sc}${amt}${secret}`).digest("hex");
async function notify(orderId, { status = "settlement", statusCode = "200", amount, signature } = {}) {
  const body = {
    order_id: orderId,
    status_code: statusCode,
    gross_amount: amount,
    transaction_status: status,
    fraud_status: "accept",
    payment_type: "qris",
    signature_key: signature ?? sign(orderId, statusCode, amount),
  };
  const r = await fetch(`${BASE}/api/midtrans/notification`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, text: await r.text() };
}

try {
  // ---------- setup (Super Admin) ----------
  const svc = Object.fromEntries(must(await sdb.from("services").select("id, name, price").eq("is_active", true), "services").map((s) => [s.name, s]));
  const pm = Object.fromEntries(must(await sdb.from("payment_methods").select("id, name, gateway"), "pm").map((p) => [p.gateway ? "midtrans" : p.name, p.id]));
  check("setup: metode QRIS (Midtrans) ada", !!pm.midtrans);
  const barberId = must(await sdb.from("barbers").insert({ name: "UJI Midtrans", commission_type: "persen", commission_value: 40 }).select("id").single(), "barber").id;
  const cfg = must(await anon.rpc("booking_config"), "cfg");
  const bookingId = must(await sdb.rpc("create_booking", { p_name: "UJI Midtrans Booking", p_phone: "081299990031", p_service: svc["TRJ Cut"].id, p_barber: barberId, p_date: tomorrow, p_time: cfg.open_time, p_notes: null }), "booking");
  must(await sdb.rpc("set_booking_status", { p_booking_id: bookingId, p_status: "dikonfirmasi" }), "confirm");

  // ---------- browser: activate test accounts ----------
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
    await p.waitForFunction(() => { const b = document.querySelector("dialog[open] button[type=submit]"); return !b || !/…/.test(b.textContent); }, null, { timeout: 20000 });
    await dialogGone(p);
  }
  const card = (p, text) => p.locator("article", { hasText: text });
  const sa = await login(SA);
  await go(sa, "/pengaturan/akun");
  for (const k of ["kasir", "kost"]) {
    const act = card(sa, creds[k].email).getByRole("button", { name: "Aktifkan", exact: true });
    if (await act.count()) { await act.click(); await submit(sa); }
  }
  const cdb = await db(creds.kasir), kdb = await db(creds.kost);
  const rowOf = async (orderId, c = sdb) => (await c.from("midtrans_payments").select("*").eq("order_id", orderId).maybeSingle()).data;
  const latestOrder = async () => (await sdb.from("midtrans_payments").select("*").eq("created_by", cdb.uid).order("created_at", { ascending: false }).limit(1).maybeSingle()).data;

  // ---------- kasir UI (tablet) ----------
  const ks = await login(creds.kasir, { width: 1024, height: 1366 });
  const services = ks.locator("section[aria-labelledby=pilih-layanan]");
  const cart = ks.locator("#keranjang");
  const panel = ks.locator("dialog[open]");
  async function fillCart({ withService = true } = {}) {
    await ks.getByRole("radio", { name: "UJI Midtrans" }).click();
    if (withService) {
      await services.getByRole("button", { name: "Haircut", exact: true }).click();
      await services.getByRole("button", { name: /^Tambah TRJ Cut(,|$)/ }).click();
    }
    await cart.getByRole("button", { name: "QRIS (Midtrans)", exact: true }).click();
  }
  async function makeQris() {
    const before = (await latestOrder())?.order_id;
    await cart.getByRole("button", { name: /^Buat QRIS/ }).click();
    await ks.waitForFunction(() => !document.querySelector("#keranjang")?.textContent.includes("Membuat QRIS…"), null, { timeout: 20000 });
    await ks.waitForTimeout(300);
    const after = await latestOrder();
    return after && after.order_id !== before ? after : null;
  }
  const closePanel = async () => { await panel.getByRole("button", { name: "Tutup" }).first().click(); await dialogGone(ks); };

  // ===== 1. from a booking: countdown, QR image, close, reopen from the list, paid -> booking linked =====
  await go(ks, `/barber/kasir?booking=${bookingId}`);
  check("booking: kasir membuka transaksi dari booking", (await ks.textContent("main")).includes("Dari booking"));
  if (!(await cart.textContent()).includes("TRJ Cut")) {
    await services.getByRole("button", { name: "Haircut", exact: true }).click();
    await services.getByRole("button", { name: /^Tambah TRJ Cut(,|$)/ }).click();
  }
  await fillCart({ withService: false });
  check("UI: tombol berubah jadi Buat QRIS · Rp 60.000", (await cart.getByRole("button", { name: /^Buat QRIS/ }).textContent()).includes("Rp 60.000"));
  const o1 = await makeQris();
  check("charge: baris midtrans_payments dibuat (pending, Rp 60.000)", o1?.status === "pending" && Number(o1.amount) === 60000, JSON.stringify(o1)?.slice(0, 200));
  check("charge: stub menerima order_id dan nominal sama", stub.orders.get(o1?.order_id)?.gross_amount === "60000.00", "server tidak memakai stub? jalankan lewat run-all");
  check("charge: booking_id tersimpan di baris order", o1?.booking_id === bookingId);
  check("charge: created_by = kasir, tanpa transaksi", o1?.created_by === cdb.uid && !o1?.transaction_id && !o1?.finalized_at);
  await panel.waitFor({ timeout: 10000 }).catch(() => {});
  const cd = await panel.locator('[aria-label^="Sisa waktu"]').textContent().catch(() => "");
  check("panel: hitung mundur tampil (14:xx)", /^1[34]:\d\d$/.test(cd ?? ""), cd);
  await ks.waitForFunction(() => { const i = document.querySelector("dialog[open] img"); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 10000 }).catch(() => {});
  check("panel: gambar QR termuat lewat /api/midtrans/qr", await panel.locator("img").evaluate((i) => i.complete && i.naturalWidth > 0 && i.src.includes("/api/midtrans/qr/")).catch(() => false));
  await ks.screenshot({ path: out("midtrans/panel-tablet.png") });
  await closePanel();
  await go(ks, "/barber/kasir");
  const openList = ks.locator("section[aria-labelledby=qris-terbuka]");
  check("daftar: QR yang ditutup muncul (menunggu pembayaran · dari booking)", (await openList.textContent().catch(() => "")).includes("dari booking"));
  // A different customer's cart is being filled while the old QR is reopened: it must survive.
  await ks.getByRole("radio", { name: "UJI Midtrans" }).click();
  await services.getByRole("button", { name: "Haircut", exact: true }).click();
  await services.getByRole("button", { name: /^Tambah TRJ Kids(,|$)/ }).click();
  await openList.getByRole("button", { name: /^Buka QRIS/ }).first().click();
  await panel.waitFor({ timeout: 10000 }).catch(() => {});
  await stubSet({ order_id: o1.order_id, transaction_status: "settlement" });
  await waitText(ks, "dialog[open]", "Transaksi tersimpan", 20000);
  check("buka ulang: lunas -> transaksi tersimpan otomatis", (await panel.textContent().catch(() => "")).includes("Transaksi tersimpan"));
  const r1 = await rowOf(o1.order_id);
  const t1 = r1?.transaction_id ? (await sdb.from("barber_transactions").select("id, total, booking_id, payment_method_id, proof_path, created_by").eq("id", r1.transaction_id).single()).data : null;
  check("finalize: order settlement, finalized_at terisi", r1?.status === "settlement" && !!r1.finalized_at);
  check("finalize: transaksi Rp 60.000, metode Midtrans, tanpa bukti, oleh kasir", Number(t1?.total) === 60000 && t1.payment_method_id === pm.midtrans && !t1.proof_path && t1.created_by === cdb.uid, JSON.stringify(t1));
  const bk = (await sdb.from("bookings").select("status, transaction_id").eq("id", bookingId).single()).data;
  check("booking tertaut setelah QR dibuka ulang (selesai, transaction_id sama)", t1?.booking_id === bookingId && bk.status === "selesai" && bk.transaction_id === t1?.id, JSON.stringify(bk));
  await panel.getByRole("button", { name: "Selesai" }).click(); await dialogGone(ks);
  check("buka ulang: keranjang pelanggan lain tidak terhapus (TRJ Kids masih ada)", (await cart.textContent()).includes("TRJ Kids"));
  await go(ks, "/barber/kasir");

  // ===== 2. webhook: signature, unknown order, amount mismatch, settlement, duplicate, no downgrade =====
  await fillCart();
  const o2 = await makeQris();
  await closePanel();
  const amt = stub.orders.get(o2?.order_id)?.gross_amount;
  check("order 2 dibuat (pending)", o2?.status === "pending" && amt === "60000.00");
  const bad = await notify(o2.order_id, { status: "settlement", amount: amt, signature: "0".repeat(128) });
  check("webhook: signature salah -> 401 tanpa isi", bad.status === 401 && bad.text === "", `${bad.status} ${bad.text}`);
  const badKey = await notify(o2.order_id, { status: "settlement", amount: amt, signature: sign(o2.order_id, "200", amt, "UJI-kunci-lain") });
  check("webhook: ditandatangani kunci lain -> 401", badKey.status === 401);
  const tampered = await notify(o2.order_id, { status: "settlement", amount: "1000.00", signature: sign(o2.order_id, "200", amt) });
  check("webhook: nominal diubah setelah ditandatangani -> 401", tampered.status === 401);
  const noJson = await fetch(`${BASE}/api/midtrans/notification`, { method: "POST", body: "bukan json" });
  check("webhook: body bukan JSON -> 401", noJson.status === 401);
  const foreign = await notify("ORDER-LAIN-123", { amount: "1000.00" });
  check("webhook: order bukan milik aplikasi (signature sah) -> 200", foreign.status === 200);
  check("webhook: payload palsu tidak mengubah DB (masih pending)", (await rowOf(o2.order_id)).status === "pending");
  const pend = await notify(o2.order_id, { status: "pending", statusCode: "201", amount: amt });
  check("webhook: notifikasi pending sah -> 200, tetap pending", pend.status === 200 && (await rowOf(o2.order_id)).status === "pending");
  // Status API says settlement but with another amount: rejected, stays pending.
  await stubSet({ order_id: o2.order_id, transaction_status: "settlement", gross_amount: "1000.00" });
  const mis = await notify(o2.order_id, { amount: "1000.00" });
  const rm = await rowOf(o2.order_id);
  check("webhook: nominal tidak cocok dengan DB -> 200, status tetap pending", mis.status === 200 && rm.status === "pending" && !rm.finalized_at, `${mis.status} ${rm.status}`);
  await stubSet({ order_id: o2.order_id, gross_amount: amt });
  // Payload says pending, status API says settlement: the status API wins.
  const ok1 = await notify(o2.order_id, { status: "pending", statusCode: "201", amount: amt });
  const rs = await rowOf(o2.order_id);
  check("webhook: status diambil dari status API (payload pending, API settlement) -> settlement", ok1.status === 200 && rs.status === "settlement", rs.status);
  check("webhook: raw_payload disimpan tanpa signature_key", !!rs.raw_payload && !JSON.stringify(rs.raw_payload).includes("signature") && rs.raw_payload.notification?.order_id === o2.order_id);
  const dup = await notify(o2.order_id, { amount: amt });
  const rd = await rowOf(o2.order_id);
  check("webhook: duplikat -> 200, tetap satu baris settlement", dup.status === 200 && rd.status === "settlement" && (await sdb.from("midtrans_payments").select("id").eq("order_id", o2.order_id)).data.length === 1);
  await stubSet({ order_id: o2.order_id, transaction_status: "expire" });
  const late = await notify(o2.order_id, { status: "expire", statusCode: "202", amount: amt });
  check("webhook: notifikasi expire terlambat -> 200, settlement tidak turun", late.status === 200 && (await rowOf(o2.order_id)).status === "settlement");
  await stubSet({ order_id: o2.order_id, transaction_status: "settlement" });
  check("webhook: belum ada transaksi (finalize hanya oleh kasir)", !(await rowOf(o2.order_id)).transaction_id);

  // ===== 3. finalize: other people's orders, booking from the row, once per order (parallel) =====
  const r2 = await rowOf(o2.order_id, cdb);
  const args = { p_barber_id: r2.barber_id, p_payment_method_id: r2.payment_method_id, p_customer_name: r2.customer_name ?? "", p_items: r2.items, p_proof_path: "", p_midtrans_order_id: o2.order_id };
  check("finalize: Super Admin tidak bisa memfinalkan order milik kasir (42501)", code(await sdb.rpc("create_barber_transaction", args)) === "42501");
  check("finalize: admin kost ditolak (42501)", code(await kdb.rpc("create_barber_transaction", args)) === "42501");
  check("finalize: order tidak dikenal ditolak (42501)", code(await cdb.rpc("create_barber_transaction", { ...args, p_midtrans_order_id: "TRJ-20260101000000-ZZZZZZ" })) === "42501");
  check("finalize: booking dari client yang beda dengan baris ditolak (22023)", code(await cdb.rpc("create_barber_transaction", { ...args, p_booking_id: bookingId })) === "22023");
  check("finalize: keranjang beda dengan order ditolak (22023)", code(await cdb.rpc("create_barber_transaction", { ...args, p_items: [{ service_id: svc["TRJ Kids"].id, qty: 1 }] })) === "22023");
  const noOrder = await cdb.rpc("create_barber_transaction", { ...args, p_midtrans_order_id: null });
  check("RPC: metode Midtrans tanpa order lunas ditolak", !!noOrder.error && noOrder.error.message.includes("hanya untuk pembayaran QRIS Midtrans"), noOrder.error?.message);
  const par = await Promise.all([cdb.rpc("create_barber_transaction", args), cdb.rpc("create_barber_transaction", args)]);
  const wins = par.filter((r) => !r.error);
  check("finalize: dua panggilan paralel -> tepat satu transaksi", wins.length === 1, par.map(code).join(","));
  const again = await cdb.rpc("create_barber_transaction", args);
  check("finalize: panggilan ketiga ditolak (sudah menjadi transaksi)", !!again.error && again.error.message.includes("sudah menjadi transaksi"), again.error?.message);
  const n2 = (await sdb.from("barber_transactions").select("id").eq("barber_id", barberId).eq("payment_method_id", pm.midtrans)).data.length;
  const rf = await rowOf(o2.order_id);
  check("finalize: total 2 transaksi Midtrans untuk UJI (order 1 + order 2), order 2 tertaut", n2 === 2 && rf.transaction_id === wins[0]?.data?.id && !!rf.finalized_at, `n=${n2}`);
  check("RPC: kasir tidak bisa memanggil midtrans_apply_status", code(await cdb.rpc("midtrans_apply_status", { p_order_id: o2.order_id, p_status: "pending", p_fraud_status: null, p_gross_amount: 60000, p_transaction_id: null, p_raw: {} })) === "42501");

  // ===== 4. RLS on midtrans_payments =====
  const own = (await cdb.from("midtrans_payments").select("order_id")).data ?? [];
  check("RLS: kasir melihat order sendiri", own.some((r) => r.order_id === o1.order_id) && own.some((r) => r.order_id === o2.order_id));
  const kRows = await kdb.from("midtrans_payments").select("order_id");
  check("RLS: admin kost tidak melihat apa pun", !kRows.error && kRows.data.length === 0, kRows.error?.message);
  const aRows = await anon.from("midtrans_payments").select("order_id");
  check("RLS: anonim tidak bisa membaca", !!aRows.error || aRows.data.length === 0);
  check("RLS: Super Admin melihat order kasir", !!(await rowOf(o2.order_id)));
  check("RLS: kasir tidak bisa insert", !!(await cdb.from("midtrans_payments").insert({ order_id: "TRJ-20260101000000-UJIUJI", amount: 1000, items: [{ service_id: svc["TRJ Cut"].id, qty: 1 }], barber_id: barberId, payment_method_id: pm.midtrans }).select("id")).error);
  const upd = await cdb.from("midtrans_payments").update({ amount: 1 }).eq("order_id", o2.order_id).select("id");
  check("RLS: kasir tidak bisa update (nominal tetap)", (!!upd.error || upd.data.length === 0) && Number((await rowOf(o2.order_id)).amount) === 60000);
  const del = await cdb.from("midtrans_payments").delete().eq("order_id", o2.order_id).select("id");
  check("RLS: kasir tidak bisa delete", (!!del.error || del.data.length === 0) && !!(await rowOf(o2.order_id)));

  // ===== 5. pending limit, cancel, expire =====
  await go(ks, "/barber/kasir");
  await fillCart();
  const p1 = await makeQris(); await closePanel();
  const p2 = await makeQris(); await closePanel();
  const p3 = await makeQris(); await closePanel();
  check("batas: 3 QRIS pending dibuat", !!p1 && !!p2 && !!p3);
  const p4 = await makeQris();
  await waitText(ks, "#keranjang", "Masih ada 3 QRIS");
  check("batas: QRIS ke-4 ditolak (Masih ada 3 QRIS ...)", !p4 && (await cart.textContent()).includes("Masih ada 3 QRIS"));
  await go(ks, "/barber/kasir");
  const openNow = ks.locator("section[aria-labelledby=qris-terbuka]");
  check("daftar: 3 QR menunggu pembayaran", (await openNow.getByRole("button", { name: /^Buka QRIS/ }).count()) === 3);
  // Cancel the newest (p3, first in the list)
  await openNow.getByRole("button", { name: /^Buka QRIS/ }).first().click();
  await panel.getByRole("button", { name: "Batalkan QRIS" }).click();
  await waitText(ks, "dialog[open]", "QRIS dibatalkan", 15000);
  check("batal: panel menampilkan QRIS dibatalkan", (await panel.textContent().catch(() => "")).includes("QRIS dibatalkan"));
  check("batal: DB cancel, stub cancel", (await rowOf(p3.order_id)).status === "cancel" && stub.orders.get(p3.order_id)?.transaction_status === "cancel");
  await panel.getByRole("button", { name: "Tutup", exact: true }).last().click(); await dialogGone(ks);
  // Expire p2 at Midtrans; the open panel's poll picks it up
  await go(ks, "/barber/kasir");
  await ks.locator("section[aria-labelledby=qris-terbuka]").getByRole("button", { name: /^Buka QRIS/ }).first().click();
  await stubSet({ order_id: p2.order_id, transaction_status: "expire" });
  await waitText(ks, "dialog[open]", "kedaluwarsa", 15000);
  check("expire: panel menampilkan QR kedaluwarsa", (await panel.textContent().catch(() => "")).includes("kedaluwarsa"));
  check("expire: DB expire, tidak ada transaksi", (await rowOf(p2.order_id)).status === "expire" && !(await rowOf(p2.order_id)).transaction_id);
  await panel.getByRole("button", { name: "Tutup", exact: true }).last().click(); await dialogGone(ks);
  check("gambar QR: order yang sudah expire -> 404", (await ks.request.get(`${BASE}/api/midtrans/qr/${p2.order_id}`)).status() === 404);
  check("gambar QR: kasir, order sendiri yang pending -> 200 image", await ks.request.get(`${BASE}/api/midtrans/qr/${p1.order_id}`).then((r) => r.status() === 200 && r.headers()["content-type"].startsWith("image/")));
  check("gambar QR: Super Admin, order milik kasir -> 404", (await sa.request.get(`${BASE}/api/midtrans/qr/${p1.order_id}`)).status() === 404);
  const ko = await login(creds.kost, { width: 390, height: 844 });
  check("gambar QR: admin kost -> 403", (await ko.request.get(`${BASE}/api/midtrans/qr/${p1.order_id}`)).status() === 403);

  // ===== 6. Midtrans down =====
  await stubMode("down");
  const downHook = await notify(p1.order_id, { status: "pending", statusCode: "201", amount: "60000.00" });
  check("down: webhook -> 503 (Midtrans mengulang nanti)", downHook.status === 503);
  await go(ks, "/barber/kasir");
  await fillCart();
  const pd = await makeQris();
  await waitText(ks, "#keranjang", "Midtrans sedang tidak bisa dihubungi");
  check("down: pesan jelas + saran QRIS biasa", (await cart.textContent()).includes("Midtrans sedang tidak bisa dihubungi. Pakai metode QRIS biasa dengan foto bukti."));
  const failedRow = await latestOrder();
  check("down: order gagal ditutup (failure, tanpa QR), panel tidak terbuka", pd?.order_id === failedRow?.order_id && failedRow?.status === "failure" && !failedRow.qr_url && (await ks.locator("dialog[open]").count()) === 0, failedRow?.status);
  await stubMode("ok");
  await ks.screenshot({ path: out("midtrans/down-tablet.png") });

  // ===== 7. rent_payments guard: gateway method rejected for admin kost (and Super Admin) =====
  const roomId = must(await sdb.from("rooms").insert({ room_number: "UJ61", floor: 1, sort_order: 961, price: 700000, description: "UJI" }).select("id").single(), "room").id;
  const tenantId = must(await sdb.from("tenants").insert({ room_id: roomId, full_name: "UJI Midtrans Penghuni", phone: "081299990032", start_date: today }).select("id").single(), "tenant").id;
  const invId = must(await sdb.from("rent_invoices").insert({ tenant_id: tenantId, room_id: roomId, period_start: "2031-01-01", period_end: "2031-01-31", amount: 700000, due_date: "2031-01-01", notes: "UJI" }).select("id").single(), "inv").id;
  const kp = await kdb.from("rent_payments").insert({ invoice_id: invId, amount: 100000, paid_at: today, payment_method_id: pm.midtrans }).select("id");
  check("guard: admin kost bayar tagihan dengan QRIS Midtrans ditolak (22023)", code(kp) === "22023", `${code(kp)} ${kp.error?.message}`);
  check("guard: Super Admin juga ditolak (22023)", code(await sdb.from("rent_payments").insert({ invoice_id: invId, amount: 100000, paid_at: today, payment_method_id: pm.midtrans }).select("id")) === "22023");
  check("guard: metode biasa (Tunai) tetap boleh untuk admin kost", code(await kdb.from("rent_payments").insert({ invoice_id: invId, amount: 100000, paid_at: today, payment_method_id: pm.Tunai }).select("id")) === "OK");

  // ---------- deactivate test accounts ----------
  await go(sa, "/pengaturan/akun");
  for (const k of ["kasir", "kost"]) {
    await card(sa, creds[k].email).getByRole("button", { name: "Nonaktifkan", exact: true }).click(); await submit(sa);
    check(`akun uji ${k} dinonaktifkan lagi`, (await card(sa, creds[k].email).textContent()).includes("Aktifkan"));
  }
  await browser.close();
} finally {
  await stub.close();
}

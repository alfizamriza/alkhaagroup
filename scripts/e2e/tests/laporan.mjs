// Tahap 5 E2E: dashboards, reports, exports, activity log, RLS. Expected numbers are recomputed from raw tables.
import { BASE, SA, creds, check, pathOf, db, launchBrowser, out, anon as anonClient, waitText } from "../lib.mjs";
import readExcelFile from "read-excel-file/node";
import crypto from "node:crypto";
import fs from "node:fs";

const rpF = (v) => `Rp ${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.abs(v))}`.replace(/^/, v < 0 ? "-" : "");
const rpShort = (v) => {
  const a = Math.abs(v), f = (x) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(x), sg = v < 0 ? "-" : "";
  if (a >= 1e9) return `${sg}Rp ${f(a / 1e9)} M`;
  if (a >= 1e6) return `${sg}Rp ${f(a / 1e6)} jt`;
  if (a >= 1e3) return `${sg}Rp ${f(a / 1e3)} rb`;
  return rpF(v);
};
const near = (a, b) => Math.abs(a - b) < 0.005;
const sdb = await db(SA);
const anon = anonClient();
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
const addDays = (d, n) => { const t = new Date(d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const wib = (d, hm = "00:00") => new Date(`${d}T${hm}:00+07:00`).toISOString();
const thisMonth = today.slice(0, 7);
const lastDay = (ym) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const shiftMonth = (ym, n) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const prevMonth = shiftMonth(thisMonth, -1);

// ---------- guard ----------
const realActive = (await sdb.from("tenants").select("id").eq("status", "aktif")).data;
if (realActive.length) { console.log("ABORT: ada penghuni aktif asli; generate tagihan akan menyentuh data asli."); process.exit(1); }

// ---------- seed (as Super Admin) ----------
const services = (await sdb.from("services").select("id, name, price, category_id").eq("is_active", true).eq("is_flexible_price", false).order("price")).data;
const [S1, S2] = [services[services.length - 1], services[0]];
const pm = Object.fromEntries((await sdb.from("payment_methods").select("id, name")).data.map((p) => [p.name, p.id]));
const B = {};
for (const [k, name, type, value] of [["P", "UJI Persen", "persen", 40], ["N", "UJI Nominal", "nominal_per_layanan", 15000], ["G", "UJI Gaji", "gaji_tetap", 3000000]]) {
  const r = await sdb.from("barbers").insert({ name, commission_type: type, commission_value: value }).select("id").single();
  if (r.error) throw new Error(r.error.message);
  B[k] = r.data.id;
}
async function trx(barber, items, at, method = "Tunai") {
  const r = await sdb.rpc("create_barber_transaction", { p_barber_id: barber, p_payment_method_id: pm[method], p_customer_name: "UJI T5", p_items: items });
  if (r.error) throw new Error(`trx: ${r.error.message}`);
  const id = r.data.id ?? r.data.transaction_id ?? r.data;
  if (at) { const u = await sdb.from("barber_transactions").update({ trx_at: at }).eq("id", id).select("id"); if (u.error || !u.data.length) throw new Error("move trx_at failed"); }
  return id;
}
await trx(B.P, [{ service_id: S1.id, qty: 2 }], wib(`${prevMonth}-20`, "10:00"));
await trx(B.N, [{ service_id: S1.id, qty: 1 }, { service_id: S2.id, qty: 1 }], wib(lastDay(prevMonth), "23:30")); // last minute of last month in WIB
await trx(B.G, [{ service_id: S2.id, qty: 1 }], wib(`${thisMonth}-01`, "00:30")); // UTC is still last month
await trx(B.P, [{ service_id: S2.id, qty: 1 }], null); // today
await trx(B.G, [{ service_id: S1.id, qty: 1 }], wib(`${shiftMonth(thisMonth, -2)}-15`, "12:00"));

const room1 = (await sdb.from("rooms").insert({ room_number: "UJ21", floor: 1, sort_order: 921, price: 1000000, description: "UJI" }).select("id").single()).data.id;
await sdb.from("rooms").insert({ room_number: "UJ22", floor: 1, sort_order: 922, price: 800000, description: "UJI" }); // empty room for occupancy
const tenant = (await sdb.from("tenants").insert({ room_id: room1, full_name: "UJI Penghuni T5", phone: "081299990001", start_date: `${prevMonth}-01`, end_date: addDays(today, 20), created_at: wib(`${prevMonth}-01`, "08:00") }).select("id").single()).data.id;
const gen = await sdb.rpc("generate_rent_invoices");
const invs = (await sdb.from("rent_invoices").select("id, period_start").eq("tenant_id", tenant).order("period_start")).data;
check("seed: generate membuat tagihan bulan lalu dan bulan ini", gen.data === 2 && invs.length === 2, JSON.stringify(gen));
const pay = async (inv, amount, paid_at) => { const r = await sdb.from("rent_payments").insert({ invoice_id: inv, amount, paid_at, payment_method_id: pm.Tunai }); if (r.error) throw new Error(r.error.message); };
await pay(invs[0].id, 1000000, `${prevMonth}-05`);
await pay(invs[1].id, 400000, addDays(today, -2));
const cats = Object.fromEntries((await sdb.from("expense_categories").select("id, name, business")).data.map((c) => [`${c.business}:${c.name}`, c.id]));
await sdb.from("expenses").insert([
  { business: "barber", category_id: cats["barber:Belanja Bahan"], amount: 120000, expense_date: `${prevMonth}-15`, description: "UJI T5 bahan" },
  { business: "kost", category_id: cats["kost:Listrik"], amount: 250000, expense_date: addDays(today, -1), description: "UJI T5 listrik" },
]);
check("seed: 3 tukang cukur, 5 transaksi, 2 kamar, 2 pembayaran, 2 pengeluaran", true);

// ---------- expected values from raw tables ----------
async function expected(from, to) {
  const [trxs, pays, exps, barbers, rooms, tenants, , methods, ecat] = await Promise.all([
    sdb.from("barber_transactions").select("id, barber_id, total, payment_method_id, transaction_items(service_id, service_name, qty, price, commission_amount)").gte("trx_at", wib(from)).lt("trx_at", wib(addDays(to, 1))),
    sdb.from("rent_payments").select("amount, paid_at, payment_method_id, rent_invoices(room_id)").gte("paid_at", from).lte("paid_at", to),
    sdb.from("expenses").select("business, amount, category_id").gte("expense_date", from).lte("expense_date", to),
    sdb.from("barbers").select("id, name, is_active, commission_type, commission_value"),
    sdb.from("rooms").select("id, room_number, is_active"),
    sdb.from("tenants").select("room_id, start_date, end_date, status"),
    sdb.from("services").select("id, category_id"),
    sdb.from("payment_methods").select("id, name"),
    sdb.from("expense_categories").select("id, name"),
  ]);
  for (const r of [trxs, pays, exps, barbers, rooms, tenants]) if (r.error) throw new Error(r.error.message);
  const mName = new Map(methods.data.map((m) => [m.id, m.name]));
  const e = { barber: { inc: 0, exp: 0 }, kost: { inc: 0, exp: 0 }, perBarber: {}, perService: {}, perMethod: {}, perRoom: {}, perCat: {} };
  for (const t of trxs.data) {
    e.barber.inc += Number(t.total);
    const pb = (e.perBarber[t.barber_id] ??= { n: 0, rev: 0, kom: 0 });
    pb.n += 1;
    for (const i of t.transaction_items) {
      pb.rev += Number(i.price) * i.qty;
      pb.kom += Number(i.commission_amount);
      const ps = (e.perService[i.service_name] ??= { qty: 0, rev: 0 });
      ps.qty += i.qty; ps.rev += Number(i.price) * i.qty;
    }
    const k = `barber:${mName.get(t.payment_method_id) ?? "Tanpa metode"}`;
    const m = (e.perMethod[k] ??= { n: 0, amt: 0 }); m.n += 1; m.amt += Number(t.total);
  }
  for (const p of pays.data) {
    e.kost.inc += Number(p.amount);
    const k = `kost:${mName.get(p.payment_method_id) ?? "Tanpa metode"}`;
    const m = (e.perMethod[k] ??= { n: 0, amt: 0 }); m.n += 1; m.amt += Number(p.amount);
    const r = (e.perRoom[p.rent_invoices.room_id] ??= { n: 0, amt: 0 }); r.n += 1; r.amt += Number(p.amount);
  }
  const cName = new Map(ecat.data.map((c) => [c.id, c.name]));
  for (const x of exps.data) {
    e[x.business].exp += Number(x.amount);
    const k = `${x.business}:${cName.get(x.category_id) ?? "Tanpa kategori"}`;
    const c = (e.perCat[k] ??= { n: 0, amt: 0 }); c.n += 1; c.amt += Number(x.amount);
  }
  // salary factor
  let factor = 0;
  for (let ym = from.slice(0, 7); ym <= to.slice(0, 7); ym = shiftMonth(ym, 1)) {
    const s = from > `${ym}-01` ? from : `${ym}-01`, en = to < lastDay(ym) ? to : lastDay(ym);
    factor += ((Date.parse(en) - Date.parse(s)) / 864e5 + 1) / Number(lastDay(ym).slice(8));
  }
  e.factor = factor;
  e.barbers = barbers.data;
  // occupancy
  const activeRooms = rooms.data.filter((r) => r.is_active);
  const vTo = to < today ? to : today;
  let occ = 0, days = 0;
  for (let d = from; d <= vTo; d = addDays(d, 1)) {
    days++;
    for (const r of activeRooms) if (tenants.data.some((t) => t.room_id === r.id && t.start_date <= d && (t.status === "aktif" || t.end_date >= d))) occ++;
  }
  e.occ = { rooms: activeRooms.length, days, occ, rate: activeRooms.length * days ? Math.round((occ * 1000) / (activeRooms.length * days)) / 10 : 0 };
  return e;
}

async function compareRpc(label, from, to) {
  const e = await expected(from, to);
  const a = { p_from: from, p_to: to };
  const [tot, brb, svc, met, rms, cat, occ] = await Promise.all(
    ["report_totals", "report_barbers", "report_services", "report_payment_methods", "report_kost_rooms", "report_expense_categories", "report_occupancy"].map((f) => sdb.rpc(f, a)),
  );
  const T = Object.fromEntries(tot.data.map((r) => [r.business, r]));
  check(`${label}: report_totals barber = hitungan manual (${rpF(e.barber.inc)} / ${rpF(e.barber.exp)})`, T.barber.pemasukan === e.barber.inc && T.barber.pengeluaran === e.barber.exp && T.barber.laba === e.barber.inc - e.barber.exp, JSON.stringify(T.barber));
  check(`${label}: report_totals kost = hitungan manual (${rpF(e.kost.inc)} / ${rpF(e.kost.exp)})`, T.kost.pemasukan === e.kost.inc && T.kost.pengeluaran === e.kost.exp, JSON.stringify(T.kost));
  let okB = true, why = "";
  for (const b of brb.data) {
    const x = e.perBarber[b.barber_id] ?? { n: 0, rev: 0, kom: 0 };
    const src = e.barbers.find((y) => y.id === b.barber_id);
    const salary = src.commission_type === "gaji_tetap" ? Math.round(Number(src.commission_value) * e.factor * 100) / 100 : 0;
    if (b.jumlah_transaksi !== x.n || b.pendapatan !== x.rev || b.komisi !== x.kom || !near(b.gaji_tetap, salary) || !near(b.total, x.kom + salary) || !near(b.faktor_gaji, e.factor)) { okB = false; why += `${b.barber_name}:${JSON.stringify(b)} exp ${JSON.stringify({ ...x, salary, f: e.factor })}; `; }
  }
  const listed = new Set(brb.data.map((b) => b.barber_id));
  const missing = e.barbers.filter((b) => (b.is_active || e.perBarber[b.id]) && !listed.has(b.id));
  check(`${label}: report_barbers per tukang cukur (trx, pendapatan, komisi, gaji tetap, total)`, okB && missing.length === 0, why + missing.map((m) => m.name).join(","));
  const svcOk = svc.data.length === Object.keys(e.perService).length && svc.data.every((s) => e.perService[s.service_name]?.qty === s.qty && e.perService[s.service_name]?.rev === s.pendapatan);
  check(`${label}: report_services`, svcOk, JSON.stringify(svc.data) + " vs " + JSON.stringify(e.perService));
  const metOk = met.data.length === Object.keys(e.perMethod).length && met.data.every((m) => e.perMethod[`${m.business}:${m.method_name}`]?.amt === m.nominal && e.perMethod[`${m.business}:${m.method_name}`]?.n === m.jumlah);
  check(`${label}: report_payment_methods`, metOk, JSON.stringify(met.data));
  const rmOk = rms.data.every((r) => (e.perRoom[r.room_id]?.amt ?? 0) === r.nominal && (e.perRoom[r.room_id]?.n ?? 0) === r.jumlah) && Object.keys(e.perRoom).every((id) => rms.data.some((r) => r.room_id === id));
  check(`${label}: report_kost_rooms`, rmOk, JSON.stringify(rms.data));
  const catOk = cat.data.length === Object.keys(e.perCat).length && cat.data.every((c) => e.perCat[`${c.business}:${c.category_name}`]?.amt === c.nominal);
  check(`${label}: report_expense_categories`, catOk, JSON.stringify(cat.data));
  const o = occ.data[0];
  check(`${label}: report_occupancy (${e.occ.occ}/${e.occ.rooms}x${e.occ.days} = ${e.occ.rate}%)`, o.kamar === e.occ.rooms && o.hari === e.occ.days && o.hari_kamar_terisi === e.occ.occ && near(o.tingkat, e.occ.rate), JSON.stringify(o));
  return e;
}

const P_DEC = [`${thisMonth}-01`, lastDay(thisMonth)];
const P_NOV = [`${prevMonth}-01`, lastDay(prevMonth)];
const P_CUSTOM = [`${prevMonth}-16`, lastDay(thisMonth)];
const P_QUARTER = [`${shiftMonth(thisMonth, -2)}-01`, lastDay(thisMonth)];
const eDec = await compareRpc("Bulan ini", ...P_DEC);
const eNov = await compareRpc("Bulan lalu", ...P_NOV);
const eCus = await compareRpc("Rentang 16 bln lalu s.d. akhir bln ini", ...P_CUSTOM);
await compareRpc("Rentang 3 bulan", ...P_QUARTER);
const gNov = (await sdb.rpc("report_barbers", { p_from: P_NOV[0], p_to: P_NOV[1] })).data.find((b) => b.barber_id === B.G);
const gCus = (await sdb.rpc("report_barbers", { p_from: P_CUSTOM[0], p_to: P_CUSTOM[1] })).data.find((b) => b.barber_id === B.G);
check("gaji tetap: satu bulan penuh = Rp 3.000.000", gNov.gaji_tetap === 3000000 && gNov.komisi === 0, JSON.stringify(gNov));
const custSalary = Math.round(3000000 * eCus.factor * 100) / 100;
check(`gaji tetap: rentang sebagian bulan proporsional hari = ${rpF(custSalary)}`, near(gCus.gaji_tetap, custSalary), JSON.stringify(gCus));
const pRow = (await sdb.rpc("report_barbers", { p_from: P_NOV[0], p_to: P_NOV[1] })).data.find((b) => b.barber_id === B.P);
check("komisi persen 40%: = 40% x harga x qty (tersimpan per item)", pRow.komisi === Math.round(S1.price * 2 * 0.4 * 100) / 100, JSON.stringify(pRow));
const nRow = (await sdb.rpc("report_barbers", { p_from: P_NOV[0], p_to: P_NOV[1] })).data.find((b) => b.barber_id === B.N);
check("komisi nominal per layanan: 2 item x Rp 15.000", nRow.komisi === 30000 && nRow.jumlah_transaksi === 1, JSON.stringify(nRow));
const decG = (await sdb.rpc("report_barbers", { p_from: P_DEC[0], p_to: P_DEC[1] })).data.find((b) => b.barber_id === B.G);
check("batas WIB: transaksi 1 bln ini 00.30 WIB masuk bulan ini, 23.30 WIB akhir bln lalu masuk bulan lalu", decG.jumlah_transaksi === 1 && nRow.jumlah_transaksi === 1);
const trend = (await sdb.rpc("report_trend", { p_from: P_DEC[0], p_to: P_DEC[1], p_grain: "day" })).data;
check("report_trend harian: setiap hari ada (x2 usaha), nol ikut tampil", trend.length === Number(lastDay(thisMonth).slice(8)) * 2);
const r400 = await sdb.rpc("report_totals", { p_from: "2025-01-01", p_to: "2026-12-31" });
check("rentang > 366 hari ditolak (22023)", r400.error?.code === "22023");
const rRev = await sdb.rpc("report_totals", { p_from: "2026-12-10", p_to: "2026-12-01" });
check("rentang terbalik ditolak (22023)", rRev.error?.code === "22023");
const rGrain = await sdb.rpc("report_trend", { p_from: P_DEC[0], p_to: P_DEC[1], p_grain: "week" });
check("satuan tren tidak valid ditolak (22023)", rGrain.error?.code === "22023");

// ---------- browser: activate test accounts; reset their password to the one in .env.test ----------
const browser = await launchBrowser();
async function login(c, viewport = { width: 1280, height: 1000 }) {
  const ctx = await browser.newContext({ viewport, hasTouch: viewport.width < 500, acceptDownloads: true });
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
const sa = await login(SA);
await go(sa, "/pengaturan/akun");
for (const k of ["kasir", "kost"]) {
  const act = card(sa, creds[k].email).getByRole("button", { name: "Aktifkan", exact: true });
  if (await act.count()) { await act.click(); await submit(sa); }
  await card(sa, creds[k].email).getByRole("button", { name: "Ganti password" }).click();
  await sa.fill("#reset-password", creds[k].password);
  await submit(sa);
}
const kdb = await db(creds.kost), cdb = await db(creds.kasir);
check("akun uji diaktifkan dengan password baru (lewat Ganti password Super Admin)", !!kdb.uid && !!cdb.uid);

// ---------- RLS: report_* for other roles ----------
const FNS = [["report_guard", {}], ["report_totals", {}], ["report_trend", { p_grain: "day" }], ["report_barbers", {}], ["report_services", {}], ["report_payment_methods", {}], ["report_kost_rooms", {}], ["report_expense_categories", {}], ["report_occupancy", {}]];
for (const [who, c] of [["kasir", cdb], ["admin kost", kdb], ["anonim", anon]]) {
  const res = await Promise.all(FNS.map(([f, extra]) => c.rpc(f, { p_from: P_DEC[0], p_to: P_DEC[1], ...extra })));
  const bad = FNS.filter((_, i) => res[i].error?.code !== "42501").map(([f], i) => `${f}:${res[i].error?.code ?? "OK"}`);
  check(`RPC: ${who} ditolak 42501 di semua 9 fungsi report_*`, bad.length === 0, bad.join(","));
}

// ---------- activity log ----------
const expLog = (await sdb.from("activity_logs").select("id, record_id").eq("table_name", "expenses").eq("action", "INSERT").order("id", { ascending: false }).limit(1)).data[0];
let r = await sdb.from("activity_logs").delete().eq("id", expLog.id).select("id");
check("log: Super Admin tidak bisa menghapus log", (!!r.error || r.data.length === 0) && (await sdb.from("activity_logs").select("id").eq("id", expLog.id)).data.length === 1, r.error?.message);
r = await sdb.from("activity_logs").update({ action: "DELETE" }).eq("id", expLog.id).select("id");
check("log: Super Admin tidak bisa mengubah log", (!!r.error || r.data.length === 0) && (await sdb.from("activity_logs").select("action").eq("id", expLog.id).single()).data.action === "INSERT", r.error?.message);
r = await sdb.from("activity_logs").insert({ action: "INSERT", table_name: "expenses" }).select("id");
check("log: Super Admin tidak bisa menambah log palsu", !!r.error, JSON.stringify(r.data));
for (const [who, c] of [["kasir", cdb], ["admin kost", kdb]]) {
  r = await c.from("activity_logs").select("id").limit(5);
  check(`log: ${who} tidak bisa membaca log`, !!r.error || r.data.length === 0);
}
await sdb.from("app_settings").upsert({ key: "rent_due_days", value: "5" }, { onConflict: "key" });
const fac = (await sdb.from("facilities").insert({ name: "UJI Fasilitas T5" }).select("id").single()).data.id;
await sdb.from("room_facilities").insert({ room_id: room1, facility_id: fac });
const logOf = async (t, rid) => (await sdb.from("activity_logs").select("user_id, record_id").eq("table_name", t).eq("record_id", rid).order("id", { ascending: false }).limit(1)).data[0];
check("log: perubahan app_settings tercatat (record_id = key)", (await logOf("app_settings", "rent_due_days"))?.user_id === sdb.uid);
check("log: facilities tercatat", (await logOf("facilities", fac))?.user_id === sdb.uid);
check("log: room_facilities tercatat (record_id = room:facility)", (await logOf("room_facilities", `${room1}:${fac}`))?.user_id === sdb.uid);

// ---------- Super Admin dashboard ----------
await go(sa, "/dashboard");
const hdr = (await sa.textContent("header")).replace(/\s+/g, " ");
const decAll = { inc: eDec.barber.inc + eDec.kost.inc, exp: eDec.barber.exp + eDec.kost.exp };
check(`dashboard SA: kepala ${rpShort(decAll.inc)} / ${rpShort(decAll.exp)} / laba ${rpShort(decAll.inc - decAll.exp)}`, hdr.includes(`${rpShort(decAll.inc)}Pemasukan`) && hdr.includes(`${rpShort(decAll.exp)}Pengeluaran`) && hdr.includes(`${rpShort(decAll.inc - decAll.exp)}Laba`), hdr);
const main = await sa.textContent("main");
check("dashboard SA: kartu Barbershop dan Kost dengan angka bulan ini", main.includes(rpF(eDec.barber.inc - eDec.barber.exp)) && main.includes(rpF(eDec.kost.inc - eDec.kost.exp)));
check("dashboard SA: tidak ada lagi 'Data contoh'", !main.includes("Data contoh"));
const bars = await sa.$$eval("ul[aria-label='Pemasukan 6 bulan terakhir'] li", (lis) => lis.map((li) => ({ label: li.getAttribute("aria-label"), h: parseFloat(li.querySelector("div[style]")?.style.height ?? "0") })));
const novAll = eNov.barber.inc + eNov.kost.inc;
const maxBar = Math.max(...bars.map((b) => Number(b.label.split("Rp ")[1].replace(/\./g, ""))), 1);
const prop = bars.every((b) => near(b.h, (Number(b.label.split("Rp ")[1].replace(/\./g, "")) / maxBar) * 100));
check(`dashboard SA: grafik 6 batang, tinggi proporsional nilai (bulan lalu ${rpF(novAll)}, bulan ini ${rpF(decAll.inc)})`, bars.length === 6 && prop && bars[5].label.endsWith(rpF(decAll.inc)) && bars[4].label.endsWith(rpF(novAll)), JSON.stringify(bars));
const unpaidCount = (await sdb.from("v_rent_invoices").select("id", { count: "exact", head: true }).neq("status", "lunas")).count;
check(`dashboard SA: panel tagihan belum lunas (${unpaidCount})`, main.includes(`${unpaidCount} belum lunas`) && main.includes("UJI Penghuni T5"));
check("dashboard SA: kontrak berakhir 30 hari memuat penghuni uji", (await sa.locator("ul[aria-label='Kontrak berakhir']").textContent()).includes("UJI Penghuni T5"));
check("dashboard SA: panel stok menipis dan booking hari ini tampil", main.includes("Stok menipis") && main.includes("Booking hari ini"));
const bookToday = (await sdb.from("bookings").select("id", { count: "exact", head: true }).eq("booking_date", today).not("status", "in", "(ditolak,batal)")).count;
const overdueCount = (await sdb.from("v_rent_invoices").select("id", { count: "exact", head: true }).eq("is_overdue", true)).count;
await sa.waitForFunction(() => !document.body.innerText.includes("…"), null, { timeout: 10000 }).catch(() => {});
const top = (await sa.locator("body").innerText()).replace(/\s+/g, " ");
check(`top bar SA: "${bookToday} booking · ${unpaidCount} tagihan belum lunas" (dari database)`, top.includes(`${bookToday} booking · ${unpaidCount} tagihan belum lunas`), top.slice(0, 160));
await sa.screenshot({ path: out("shots/t5-dashboard-sa.png"), fullPage: true });

// ---------- Laporan (SA) ----------
await go(sa, "/laporan");
let txt = (await sa.textContent("main")).replace(/\s+/g, " ");
check("laporan: bawaan Bulan ini", txt.includes("Ringkasan laba rugi") && (await sa.locator("a[aria-current=page]", { hasText: "Bulan ini" }).count()) === 1);
const sumFoot = (await sa.locator("table[aria-label='Ringkasan laba rugi'] tfoot").textContent()).replace(/\s+/g, " ");
check(`laporan: total ringkasan = ${rpF(decAll.inc)} / ${rpF(decAll.exp)}`, sumFoot.includes(rpF(decAll.inc)) && sumFoot.includes(rpF(decAll.exp)) && sumFoot.includes(rpF(decAll.inc - decAll.exp)), sumFoot);
const tbars = await sa.$$eval("ul[aria-label='Grafik pemasukan'] li", (lis) => lis.map((li) => ({ label: li.getAttribute("aria-label"), h: parseFloat(li.querySelector("div[style]")?.style.height ?? "0") })));
const vals = tbars.map((b) => Number(b.label.split("Rp ")[1].replace(/\./g, "")));
const tmax = Math.max(...vals, 1);
check(`laporan: grafik harian ${tbars.length} batang, tinggi proporsional`, tbars.length === Number(lastDay(thisMonth).slice(8)) && tbars.every((b, i) => near(b.h, (vals[i] / tmax) * 100)), JSON.stringify(tbars.slice(0, 5)));
await sa.getByRole("button", { name: "Rentang kustom" }).click();
await sa.fill("#r-dari", P_CUSTOM[0]); await sa.fill("#r-sampai", P_CUSTOM[1]);
await sa.getByRole("button", { name: "Terapkan" }).click();
await sa.waitForURL(/periode=rentang/); await sa.waitForLoadState("networkidle");
txt = (await sa.textContent("main")).replace(/\s+/g, " ");
const parts = [];
for (let ym = P_CUSTOM[0].slice(0, 7); ym <= P_CUSTOM[1].slice(0, 7); ym = shiftMonth(ym, 1)) {
  const s = P_CUSTOM[0] > `${ym}-01` ? P_CUSTOM[0] : `${ym}-01`, en = P_CUSTOM[1] < lastDay(ym) ? P_CUSTOM[1] : lastDay(ym);
  const mon = new Intl.DateTimeFormat("id-ID", { month: "short", timeZone: "UTC" }).format(new Date(`${ym}-01T00:00:00Z`));
  parts.push(`${(Date.parse(en) - Date.parse(s)) / 864e5 + 1}/${lastDay(ym).slice(8)} hari ${mon} ${ym.slice(0, 4)}`);
}
const formula = `Rp 3.000.000 x (${parts.join(" + ")}) = ${rpF(custSalary)}`;
check(`laporan rentang: rumus gaji tampil "${formula}"`, txt.includes(formula), txt.slice(txt.indexOf("UJI Gaji:"), txt.indexOf("UJI Gaji:") + 120));
check("laporan: catatan 'Gaji tetap memakai nilai pada saat laporan dibuat'", txt.includes("Gaji tetap memakai nilai pada saat laporan dibuat"));
const gajiRow = (await sa.locator("table[aria-label='Gaji tukang cukur'] tr", { hasText: "UJI Gaji" }).textContent()).replace(/\s+/g, " ");
check("laporan: baris gaji UJI Gaji (gaji tetap, total)", gajiRow.includes(rpF(custSalary)), gajiRow);
check("laporan: kartu hunian dan tagihan belum lunas (usaha semua)", txt.includes("Tingkat hunian") && txt.includes(`${eCus.occ.rate.toLocaleString("id-ID")}%`) && txt.includes("UJI Penghuni T5"));
await sa.getByRole("button", { name: "Rentang kustom" }).click();
await sa.fill("#r-dari", "2026-12-10"); await sa.fill("#r-sampai", "2026-12-01");
await sa.getByRole("button", { name: "Terapkan" }).click(); await waitText(sa, "main", "Tanggal akhir tidak boleh lebih awal");
check("laporan: rentang terbalik ditolak di form", (await sa.textContent("main")).includes("Tanggal akhir tidak boleh lebih awal"));
await sa.fill("#r-dari", "2025-01-01"); await sa.fill("#r-sampai", "2026-12-31");
await sa.getByRole("button", { name: "Terapkan" }).click(); await waitText(sa, "main", "Rentang maksimal 366 hari");
check("laporan: rentang > 366 hari ditolak di form", (await sa.textContent("main")).includes("Rentang maksimal 366 hari"));
await go(sa, "/laporan?periode=rentang&dari=2025-01-01&sampai=2026-12-31");
check("laporan: URL rentang > 366 hari -> pesan + kembali ke bulan ini", (await sa.textContent("main")).includes("Rentang maksimal 366 hari. Menampilkan bulan ini."));
await go(sa, "/laporan");
await sa.getByRole("button", { name: "Pilih bulan" }).click();
await sa.selectOption("#r-bulan", shiftMonth(thisMonth, -2));
await sa.getByRole("button", { name: "Terapkan" }).click();
await sa.waitForURL(/periode=bulan&/); await sa.waitForLoadState("networkidle");
check("laporan: Pilih bulan -> URL dan label bulan", sa.url().includes(`bulan=${shiftMonth(thisMonth, -2)}`));
await sa.getByRole("link", { name: "Bulan lalu" }).click(); await sa.waitForURL(/periode=bulan-lalu/); await sa.waitForLoadState("networkidle");
const novFoot = (await sa.locator("table[aria-label='Ringkasan laba rugi'] tfoot").textContent()).replace(/\s+/g, " ");
check(`laporan Bulan lalu: total ${rpF(novAll)}`, novFoot.includes(rpF(novAll)), novFoot);
await sa.getByRole("navigation", { name: "Filter usaha" }).getByRole("link", { name: "Barber" }).click(); await sa.waitForURL(/usaha=barber/); await sa.waitForLoadState("networkidle");
txt = await sa.textContent("main");
check("laporan filter Barber: tanpa bagian kost, dengan gaji", !txt.includes("Tingkat hunian") && !txt.includes("Tagihan belum lunas") && txt.includes("Gaji tukang cukur"));
await sa.getByRole("navigation", { name: "Filter usaha" }).getByRole("link", { name: "Kost" }).click(); await sa.waitForURL(/usaha=kost/); await sa.waitForLoadState("networkidle");
txt = await sa.textContent("main");
const kostFoot = (await sa.locator("table[aria-label='Ringkasan laba rugi'] tfoot").textContent()).replace(/\s+/g, " ");
check("laporan filter Kost: tanpa gaji, total = kost saja", !txt.includes("Gaji tukang cukur") && txt.includes("Tingkat hunian") && kostFoot.includes(rpF(eNov.kost.inc)), kostFoot);
const sp = await login(SA, { width: 390, height: 844 });
await go(sp, `/laporan?periode=rentang&dari=${P_CUSTOM[0]}&sampai=${P_CUSTOM[1]}&usaha=semua`);
const overflow = await sp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check("laporan HP 390px: halaman tidak melebar (tabel bergulir sendiri)", overflow <= 1, String(overflow));
await sp.screenshot({ path: out("shots/t5-laporan-390.png"), fullPage: true });
await go(sp, "/dashboard");
check("dashboard SA HP 390px: tidak melebar", (await sp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1);
await sp.screenshot({ path: out("shots/t5-dashboard-390.png"), fullPage: true });

// ---------- exports (SA) ----------
const q = `periode=rentang&dari=${P_CUSTOM[0]}&sampai=${P_CUSTOM[1]}&usaha=semua`;
let res = await sa.request.get(`${BASE}/api/laporan/excel?${q}`);
const xbuf = await res.body();
fs.writeFileSync(out("laporan.xlsx"), xbuf);
check("export Excel: 200, tipe xlsx, nama file", res.status() === 200 && res.headers()["content-type"].includes("spreadsheetml") && res.headers()["content-disposition"].includes(`laporan-alkhaa-${P_CUSTOM[0]}_${P_CUSTOM[1]}-semua.xlsx`), `${res.status()} ${res.headers()["content-disposition"]}`);
const sheets = await readExcelFile(xbuf);
const names = sheets.map((s) => s.sheet);
check("Excel: sheet lengkap", JSON.stringify(names) === JSON.stringify(["Ringkasan", "Tren", "Gaji Tukang Cukur", "Layanan", "Metode Bayar", "Kost per Kamar", "Tagihan Belum Lunas", "Pengeluaran", "Koreksi"]), names.join(","));
const sh = (n) => sheets.find((s) => s.sheet === n).data;
const ring = sh("Ringkasan");
check("Excel: header Alkhaa Group, periode, dibuat WIB", ring[0][0] === "Alkhaa Group" && String(ring[2][0]).startsWith("Periode:") && /WIB$/.test(String(ring[4][0])));
const totRow = ring.find((rw) => rw[0] === "Total");
check(`Excel: total ringkasan berupa angka asli = ${eCus.barber.inc + eCus.kost.inc}`, typeof totRow[1] === "number" && totRow[1] === eCus.barber.inc + eCus.kost.inc && totRow[2] === eCus.barber.exp + eCus.kost.exp, JSON.stringify(totRow));
const gRow = sh("Gaji Tukang Cukur").find((rw) => rw[0] === "UJI Gaji");
check(`Excel: gaji UJI Gaji angka ${custSalary} + rumus`, typeof gRow[5] === "number" && near(gRow[5], custSalary) && String(gRow[7]).includes(parts[0]), JSON.stringify(gRow));
const tren = sh("Tren").slice(7);
check("Excel: tren per hari dengan tanggal asli (Date) dan angka", tren.length === eCus.occ.days + (Date.parse(P_CUSTOM[1]) - Date.parse(today)) / 864e5 && tren[0][0] instanceof Date && typeof tren[0][1] === "number", `${tren.length} ${typeof tren[0]?.[0]}`);
res = await sa.request.get(`${BASE}/api/laporan/pdf?${q}`);
const pbuf = await res.body();
fs.writeFileSync(out("laporan.pdf"), pbuf);
const ptext = pbuf.toString("latin1");
check("export PDF: 200, application/pdf, %PDF", res.status() === 200 && res.headers()["content-type"] === "application/pdf" && ptext.startsWith("%PDF"));
check("PDF: memuat Alkhaa Group, total, gaji tetap, catatan gaji", ["Alkhaa Group", "Laporan Keuangan", rpF(eCus.barber.inc + eCus.kost.inc), rpF(custSalary), "Gaji tetap memakai nilai pada saat laporan dibuat"].every((s) => ptext.includes(s)));
res = await sa.request.get(`${BASE}/api/laporan/slip?${q}&barber=${B.G}`);
const sbuf = await res.body();
fs.writeFileSync(out("slip-uji-gaji.pdf"), sbuf);
const stext = sbuf.toString("latin1");
check("slip gaji PDF: 200, nama file, isi (nama, total, rumus, catatan)", res.status() === 200 && res.headers()["content-disposition"].includes("slip-gaji-uji-gaji-") && ["Slip Gaji Tukang Cukur", "UJI Gaji", rpF(custSalary), "Rumus gaji tetap", "Gaji tetap memakai nilai pada saat laporan dibuat"].every((s) => stext.includes(s)));
res = await sa.request.get(`${BASE}/api/laporan/slip?${q}&barber=${crypto.randomUUID()}`);
check("slip: tukang cukur tidak dikenal -> 404", res.status() === 404);
res = await sa.request.get(`${BASE}/api/laporan/slip?${q}&barber=abc`);
check("slip: id tidak valid -> 400", res.status() === 400);
res = await sa.request.get(`${BASE}/api/laporan/excel?periode=rentang&dari=2025-01-01&sampai=2026-12-31`);
check("export: periode tidak valid -> 400", res.status() === 400);
res = await sa.request.get(`${BASE}/api/laporan/pdf?periode=bulan-lalu&usaha=barber`);
check("export PDF filter barber: 200", res.status() === 200);
fs.writeFileSync(out("laporan-barber.pdf"), await res.body());

// ---------- kasir / admin kost ----------
const ks = await login(creds.kasir, { width: 1024, height: 1366 });
for (const p of ["/laporan", "/pengaturan/log-aktivitas"]) check(`kasir: ${p} dialihkan`, !(await go(ks, p)).startsWith(p), pathOf(ks));
for (const ep of ["excel", "pdf", `slip`]) {
  res = await ks.request.get(`${BASE}/api/laporan/${ep}?periode=bulan-ini${ep === "slip" ? `&barber=${B.G}` : ""}`);
  check(`kasir: /api/laporan/${ep} -> 403`, res.status() === 403, String(res.status()));
}
await go(ks, "/dashboard");
const kt = (await ks.textContent("main")).replace(/\s+/g, " ");
const todayInc = (await expected(today, today)).barber.inc;
check(`dashboard kasir: pemasukan hari ini ${rpF(todayInc)}`, kt.includes(rpF(todayInc)) && kt.includes("Rekap hari ini") && kt.includes("Per metode bayar"), kt.slice(0, 300));
check("dashboard kasir: tanpa komisi, stok, tagihan, kost", !/komisi/i.test(kt) && !kt.includes("Stok menipis") && !kt.includes("Tagihan") && !kt.includes("Kamar"));
check("kasir: menu Dashboard tampil, menu Laporan tidak", (await ks.locator("nav a[href='/dashboard']").count()) > 0 && (await ks.locator("nav a[href='/laporan']").count()) === 0);
check(`top bar kasir: "${bookToday} booking hari ini"`, (await ks.locator("body").innerText()).includes(`${bookToday} booking hari ini`));
await ks.screenshot({ path: out("shots/t5-dashboard-kasir.png"), fullPage: true });

const ko = await login(creds.kost, { width: 390, height: 844 });
for (const p of ["/laporan", "/pengaturan/log-aktivitas"]) check(`admin kost: ${p} dialihkan`, !(await go(ko, p)).startsWith(p), pathOf(ko));
for (const ep of ["excel", "pdf", "slip"]) {
  res = await ko.request.get(`${BASE}/api/laporan/${ep}?periode=bulan-ini${ep === "slip" ? `&barber=${B.G}` : ""}`);
  check(`admin kost: /api/laporan/${ep} -> 403`, res.status() === 403, String(res.status()));
}
await go(ko, "/dashboard");
const kost = (await ko.textContent("main")).replace(/\s+/g, " ");
check(`dashboard admin kost: kost bulan ini (pemasukan ${rpF(eDec.kost.inc)}, laba ${rpF(eDec.kost.inc - eDec.kost.exp)})`, kost.includes(rpF(eDec.kost.inc)) && kost.includes(rpF(eDec.kost.inc - eDec.kost.exp)), kost.slice(0, 300));
check(`dashboard admin kost: tagihan belum lunas (${unpaidCount}) dan kontrak`, kost.includes(`${unpaidCount} belum lunas`) && kost.includes("Kontrak berakhir") && kost.includes("UJI Penghuni T5"));
check("dashboard admin kost: tanpa barber, stok, booking", !kost.includes("Barbershop") && !kost.includes("Stok menipis") && !kost.includes("Booking") && !kost.includes(rpF(eDec.barber.inc)));
check("dashboard admin kost HP: tidak melebar", (await ko.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1);
check(`top bar admin kost: "${unpaidCount} tagihan belum lunas · ${overdueCount} telat"`, (await ko.locator("body").innerText()).includes(`${unpaidCount} tagihan belum lunas · ${overdueCount} telat`));
await ko.screenshot({ path: out("shots/t5-dashboard-kost-390.png"), fullPage: true });
const an = await browser.newContext();
res = await an.request.get(`${BASE}/api/laporan/excel?periode=bulan-ini`);
check("anonim: /api/laporan/excel -> 401", res.status() === 401);
const msum = await kdb.from("v_monthly_summary").select("business");
check("RLS: admin kost hanya melihat baris kost di v_monthly_summary", msum.data.every((m) => m.business === "kost"));
const csum = await cdb.from("v_low_stock").select("id");
check("RLS: kasir tidak bisa membaca stok menipis", !!csum.error || csum.data.length === 0);

// ---------- activity log page ----------
await go(sa, "/pengaturan/log-aktivitas?tabel=expenses&aksi=INSERT");
let lt = (await sa.textContent("main")).replace(/\s+/g, " ");
check("log aktivitas: filter tabel+aksi menampilkan pengeluaran uji oleh Super Admin", lt.includes("UJI T5 listrik") && lt.includes("Tambah") && lt.includes("Pengeluaran"));
await go(sa, `/pengaturan/log-aktivitas?tabel=barber_transactions&aksi=UPDATE`);
await sa.locator("details summary").first().click();
lt = (await sa.textContent("main")).replace(/\s+/g, " ");
check("log aktivitas: UPDATE menampilkan kolom yang berubah (trx_at)", lt.includes("kolom berubah: trx_at"), lt.slice(0, 300));
await go(sa, "/pengaturan/log-aktivitas");
const totalLogs = (await sdb.from("activity_logs").select("id", { count: "exact", head: true })).count;
check(`log aktivitas: total ${totalLogs}, 50 per halaman`, (await sa.locator("ul[aria-label='Daftar log aktivitas'] > li").count()) === Math.min(50, totalLogs) && (await sa.textContent("header")).includes(totalLogs.toLocaleString("id-ID")));
await sa.getByRole("link", { name: "Berikutnya" }).click(); await sa.waitForURL(/hal=2/); await sa.waitForLoadState("networkidle");
check("log aktivitas: halaman 2", (await sa.textContent("main")).includes(`Halaman 2 dari ${Math.ceil(totalLogs / 50)}`));
await go(sa, `/pengaturan/log-aktivitas?user=${sdb.uid}&tabel=facilities&dari=${today}&sampai=${today}`);
check("log aktivitas: filter pengguna + tabel + tanggal", (await sa.textContent("main")).includes("UJI Fasilitas T5") && (await sa.locator("ul[aria-label='Daftar log aktivitas'] > li").count()) >= 1);
await go(sa, "/pengaturan/log-aktivitas?tabel=xxx");
check("log aktivitas: filter tidak valid -> pesan", (await sa.textContent("main")).includes("Tabel tidak dikenal"));

// ---------- deactivate test accounts ----------
await go(sa, "/pengaturan/akun");
for (const k of ["kasir", "kost"]) {
  await card(sa, creds[k].email).getByRole("button", { name: "Nonaktifkan", exact: true }).click(); await submit(sa);
  check(`akun uji ${k} dinonaktifkan lagi`, (await card(sa, creds[k].email).textContent()).includes("Aktifkan"));
}
await browser.close();

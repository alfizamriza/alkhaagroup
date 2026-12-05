// Bell "Perlu ditindak" in the top bar (src/lib/action-items.ts). Counts come from the database with
// each role's session (RLS). The test reads each role's counts, adds one UJI item of every kind, and
// expects exactly +1 per item for the roles that may see it and nothing for the others.
import { BASE, SA, creds, check, db, launchBrowser, anon as anonClient, jkt, dialogGone } from "../lib.mjs";

const sdb = await db(SA);
const anon = anonClient();
const plus = (n) => jkt(new Date(Date.now() + n * 86400000));
const must = (r, label) => {
  if (r.error) throw new Error(`${label}: ${r.error.message}`);
  return r.data;
};

const browser = await launchBrowser();
async function login(c, viewport = { width: 390, height: 844 }) {
  const ctx = await browser.newContext({ viewport });
  const p = await ctx.newPage();
  await p.goto(BASE + "/login");
  await p.fill("#email", c.email);
  await p.fill("#password", c.password);
  await p.click("button[type=submit]");
  await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 }).catch(() => {});
  await p.waitForLoadState("networkidle");
  return p;
}
const card = (p, text) => p.locator("article", { hasText: text });
async function setAccounts(sa, button) {
  await sa.goto(BASE + "/pengaturan/akun");
  await sa.waitForLoadState("networkidle");
  for (const k of ["kasir", "kost"]) {
    const b = card(sa, creds[k].email).getByRole("button", { name: button, exact: true });
    if (await b.count()) {
      await b.click();
      await sa.locator("dialog[open] button[type=submit]").click();
      await dialogGone(sa);
    }
  }
}

const bell = (p) => p.getByRole("button", { name: /^Perlu ditindak/ });
/** Opens the bell (fresh counts from the server action) and returns { key words -> count }. */
async function readBell(p) {
  await p.goto(BASE + "/dashboard");
  await p.waitForLoadState("networkidle");
  await bell(p).click();
  const panel = p.getByRole("dialog", { name: "Perlu ditindak" });
  await panel.waitFor({ timeout: 10000 });
  await p.waitForFunction(() => !document.querySelector('[role=dialog] [aria-label="Memuat"]'), null, { timeout: 15000 }).catch(() => {});
  const rows = await panel.locator("li a").evaluateAll((as) => as.map((a) => ({ text: a.textContent, href: a.getAttribute("href") })));
  const get = (word) => {
    const r = rows.find((x) => x.text.includes(word));
    return r ? Number(r.text.match(/(\d+)\s*$/)?.[1] ?? 0) : 0;
  };
  const res = {
    booking: get("Booking menunggu"),
    qris: get("QRIS Midtrans"),
    telat: get("Tagihan kost telat"),
    tempo: get("jatuh tempo"),
    kontrak: get("Kontrak penghuni"),
    stok: get("Stok menipis"),
    rows,
    badge: await bell(p).getAttribute("aria-label"),
  };
  await p.keyboard.press("Escape");
  return res;
}

const sa = await login(SA, { width: 1280, height: 900 });
await setAccounts(sa, "Aktifkan");
const ks = await login(creds.kasir);
const ko = await login(creds.kost, { width: 768, height: 1024 });

const before = { sa: await readBell(sa), kasir: await readBell(ks), kost: await readBell(ko) };

// ---------- UJI data: one item of each kind ----------
const svc = must(await sdb.from("services").select("id").eq("name", "TRJ Cut").single(), "svc");
const barberId = must(await sdb.from("barbers").insert({ name: "UJI Ditindak", commission_type: "persen", commission_value: 40 }).select("id").single(), "barber").id;
const cfg = must(await anon.rpc("booking_config"), "cfg");
must(await sdb.rpc("create_booking", { p_name: "UJI Ditindak Booking", p_phone: "081299990041", p_service: svc.id, p_barber: barberId, p_date: plus(1), p_time: cfg.open_time, p_notes: null }), "booking");
const roomId = must(await sdb.from("rooms").insert({ room_number: "UJ71", floor: 1, sort_order: 971, price: 700000, description: "UJI" }).select("id").single(), "room").id;
const tenantId = must(await sdb.from("tenants").insert({ room_id: roomId, full_name: "UJI Ditindak Penghuni", phone: "081299990042", start_date: plus(-40), end_date: plus(10) }).select("id").single(), "tenant").id;
const inv = (start, end, due) => sdb.from("rent_invoices").insert({ tenant_id: tenantId, room_id: roomId, period_start: start, period_end: end, amount: 700000, due_date: due, notes: "UJI" }).select("id");
must(await inv("2032-01-01", "2032-01-31", plus(-2)), "inv telat"); // overdue
must(await inv("2032-02-01", "2032-02-28", plus(2)), "inv tempo"); // due in 2 days

const after = { sa: await readBell(sa), kasir: await readBell(ks), kost: await readBell(ko) };
const d = (who, k) => after[who][k] - before[who][k];

check("kasir: booking menunggu +1", d("kasir", "booking") === 1, JSON.stringify({ b: before.kasir.booking, a: after.kasir.booking }));
check("kasir: tidak melihat tagihan, kontrak, stok", after.kasir.telat + after.kasir.tempo + after.kasir.kontrak + after.kasir.stok === 0);
check("admin kost: tagihan telat +1, jatuh tempo +1, kontrak +1", d("kost", "telat") === 1 && d("kost", "tempo") === 1 && d("kost", "kontrak") === 1, JSON.stringify([before.kost, after.kost].map((r) => [r.telat, r.tempo, r.kontrak])));
check("admin kost: tidak melihat booking, QRIS, stok", after.kost.booking + after.kost.qris + after.kost.stok === 0);
check("Super Admin: booking, telat, jatuh tempo, kontrak masing-masing +1", ["booking", "telat", "tempo", "kontrak"].every((k) => d("sa", k) === 1), JSON.stringify(["booking", "telat", "tempo", "kontrak"].map((k) => d("sa", k))));
const total = (r) => r.booking + r.qris + r.telat + r.tempo + r.kontrak + r.stok;
check("badge: angka sama dengan jumlah item (kasir, admin kost)", after.kasir.badge === `Perlu ditindak: ${total(after.kasir)}` && after.kost.badge === `Perlu ditindak: ${total(after.kost)}`, `${after.kasir.badge} / ${after.kost.badge}`);
check("tautan: telat -> /kost/tagihan?status=telat, kontrak -> /kost", after.kost.rows.some((r) => r.text.includes("telat") && r.href === "/kost/tagihan?status=telat") && after.kost.rows.some((r) => r.text.includes("Kontrak") && r.href === "/kost"));

await ko.goto(BASE + "/dashboard");
await ko.waitForLoadState("networkidle");
await bell(ko).click();
await ko.getByRole("dialog", { name: "Perlu ditindak" }).getByRole("link", { name: /Tagihan kost telat/ }).click();
await ko.waitForURL((u) => u.pathname === "/kost/tagihan", { timeout: 15000 }).catch(() => {});
check("klik item membuka halaman tagihan telat dan menutup panel", new URL(ko.url()).search === "?status=telat" && (await ko.getByRole("dialog", { name: "Perlu ditindak" }).count()) === 0, ko.url());
check("kasir 390px: panel muat di layar", await (async () => {
  await ks.goto(BASE + "/dashboard");
  await ks.waitForLoadState("networkidle");
  await bell(ks).click();
  const box = await ks.getByRole("dialog", { name: "Perlu ditindak" }).boundingBox();
  await ks.keyboard.press("Escape");
  return !!box && box.x >= 0 && box.x + box.width <= 390;
})());

await setAccounts(sa, "Nonaktifkan");
for (const k of ["kasir", "kost"]) check(`akun uji ${k} dinonaktifkan lagi`, (await card(sa, creds[k].email).textContent()).includes("Aktifkan"));
await browser.close();

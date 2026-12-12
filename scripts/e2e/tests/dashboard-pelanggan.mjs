// Dashboard card "Pelanggan belum balik" (migration 20261215, customer_winback_card): ranges 21-29 and
// >= 30 days, opt-out / no consent / no visits / < 21 days excluded, reminded < 14 days shown disabled,
// "Ingatkan" records exactly one customer_reminders row per click (wa.me intercepted), kasir and Super
// Admin see the card, admin kost does not and is refused by the function. Test rows start with "UJI".
import { BASE, SA, creds, check, db, launchBrowser, dialogGone, waitText, out } from "../lib.mjs";

const sdb = await db(SA);
const must = (r, label) => {
  if (r.error) throw new Error(`${label}: ${r.error.message}`);
  return r.data;
};

const browser = await launchBrowser();
async function login(c, viewport = { width: 390, height: 844 }) {
  const ctx = await browser.newContext({ viewport });
  await ctx.route(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "wa" }));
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

const sa = await login(SA, { width: 1280, height: 900 });
await setAccounts(sa, "Aktifkan");
try {
  const kdb = await db(creds.kasir);
  const odb = await db(creds.kost);

  // ---------- data: one visit each, moved back by Super Admin ----------
  const svc = must(await sdb.from("services").select("id").eq("name", "TRJ Cut").single(), "svc");
  const pm = must(await sdb.from("payment_methods").select("id").eq("is_active", true).eq("requires_proof", false).is("gateway", null).limit(1).single(), "pm");
  const barberId = must(await sdb.from("barbers").insert({ name: "UJI Kartu", commission_type: "persen", commission_value: 40 }).select("id").single(), "barber").id;
  const people = [
    ["UJI Kartu 20", 20, true],
    ["UJI Kartu 22", 22, true],
    ["UJI Kartu 28", 28, true],
    ["UJI Kartu 29", 29, true],
    ["UJI Kartu 30", 30, true],
    ["UJI Kartu 45", 45, true],
    ["UJI Kartu Jeda", 26, true],
    ["UJI Kartu OptOut", 25, true],
    ["UJI Kartu TanpaIzin", 25, false],
    ["UJI Kartu TanpaKunjungan", null, true],
  ];
  const id = {};
  for (const [i, [name, days, consent]] of people.entries()) {
    const c = must(await sdb.from("customers").insert({ name, phone: `0812999903${String(i).padStart(2, "0")}`, marketing_consent: consent }).select("id").single(), name);
    id[name] = c.id;
    if (days === null) continue;
    const t = must(await kdb.rpc("create_barber_transaction", { p_barber_id: barberId, p_payment_method_id: pm.id, p_customer_name: null, p_items: [{ service_id: svc.id, qty: 1 }], p_customer_id: c.id }), "trx");
    must(await sdb.from("barber_transactions").update({ trx_at: new Date(Date.now() - days * 86400000).toISOString() }).eq("id", t.id).select("id"), "backdate");
  }
  must(await sdb.from("customers").update({ opt_out_at: new Date().toISOString() }).eq("id", id["UJI Kartu OptOut"]).select("id"), "optout");
  must(await kdb.from("customer_reminders").insert({ customer_id: id["UJI Kartu Jeda"], message_text: "UJI pengingat sebelumnya" }).select("id"), "reminder");

  // ---------- database: ranges and exclusions ----------
  const tab = async (t, client = kdb, limit = 50) => {
    const r = await client.rpc("customer_winback_card", { p_tab: t, p_limit: limit });
    if (r.error) throw new Error(`${t}: ${r.error.message}`);
    return r.data;
  };
  const uji = (rows) => rows.filter((r) => r.name.startsWith("UJI Kartu")).map((r) => r.name);
  const three = await tab("3_minggu");
  const month = await tab("1_bulan");
  check("tab 3 minggu: 21-29 hari, paling lama dulu", JSON.stringify(uji(three)) === JSON.stringify(["UJI Kartu 29", "UJI Kartu 28", "UJI Kartu Jeda", "UJI Kartu 22"]), JSON.stringify(uji(three)));
  check("tab 1 bulan+: >= 30 hari, paling lama dulu", JSON.stringify(uji(month)) === JSON.stringify(["UJI Kartu 45", "UJI Kartu 30"]), JSON.stringify(uji(month)));
  const all = [...uji(three), ...uji(month)];
  check("dikecualikan: opt-out, tanpa izin, tanpa kunjungan, < 21 hari", !["UJI Kartu OptOut", "UJI Kartu TanpaIzin", "UJI Kartu TanpaKunjungan", "UJI Kartu 20"].some((n) => all.includes(n)));
  const row29 = three.find((r) => r.name === "UJI Kartu 29");
  check("baris memuat hari dan layanan terakhir", row29?.days_since_last_visit === 29 && row29?.last_service === "TRJ Cut", JSON.stringify(row29));
  check("baris yang baru diingatkan membawa waktu pengingat (tombol nonaktif di UI)", !!three.find((r) => r.name === "UJI Kartu Jeda")?.last_reminder_at);
  check("LIMIT: paling banyak 5 baris", (await tab("3_minggu", kdb, 5)).length <= 5);
  const sa3 = await tab("3_minggu", sdb);
  check("Super Admin melihat data yang sama", JSON.stringify(uji(sa3)) === JSON.stringify(uji(three)));
  const ko = await odb.rpc("customer_winback_card", { p_tab: "3_minggu", p_limit: 5 });
  check("admin kost: fungsi kartu ditolak", ko.error?.code === "42501", ko.error?.code);

  // ---------- kasir dashboard (phone) ----------
  const ks = await login(creds.kasir);
  await ks.goto(BASE + "/dashboard");
  await ks.waitForLoadState("networkidle");
  const region = ks.getByRole("region", { name: "Pelanggan belum balik" });
  check("kasir: kartu Pelanggan belum balik tampil", (await region.count()) === 1);
  const rowOf = (name) => region.locator("li", { hasText: name });
  check("kasir: tab 3 minggu memuat pelanggan 21-29 hari", (await rowOf("UJI Kartu 29").count()) === 1 || (await region.locator("li").count()) === 5);
  const jeda = rowOf("UJI Kartu Jeda");
  if (await jeda.count()) {
    check("diingatkan < 14 hari: tombol nonaktif dan keterangan", (await jeda.getByRole("button").isDisabled()) && (await jeda.textContent()).includes("Diingatkan hari ini"));
  }
  const target = (await rowOf("UJI Kartu 29").count()) ? "UJI Kartu 29" : null;
  if (target) {
    const row = rowOf(target);
    const [popup] = await Promise.all([ks.context().waitForEvent("page", { timeout: 15000 }), row.getByRole("button", { name: `Ingatkan ${target} via WhatsApp` }).click()]);
    await popup.waitForURL(/wa\.me/, { timeout: 15000 }).catch(() => {});
    const wa = new URL(popup.url());
    check("Ingatkan: wa.me dengan pesan template ajak balik terisi", wa.host === "wa.me" && (wa.searchParams.get("text") ?? "").includes(target) && (wa.searchParams.get("text") ?? "").includes("29"), popup.url().slice(0, 50));
    await popup.close();
    await waitText(ks, "[role=region] li", "Sudah diingatkan", 10000);
    check("baris berubah: Sudah diingatkan, tombol nonaktif", (await row.textContent()).includes("Sudah diingatkan") && (await row.getByRole("button").isDisabled()));
    await row.getByRole("button").click({ force: true, timeout: 2000 }).catch(() => {});
    await ks.waitForTimeout(800);
    const rem = (await sdb.from("customer_reminders").select("id, sent_by").eq("customer_id", id[target])).data ?? [];
    check("customer_reminders dicatat tepat sekali (oleh kasir)", rem.length === 1 && rem[0].sent_by === kdb.uid, String(rem.length));
  } else {
    check("baris UJI Kartu 29 ada di 5 teratas", false, "data asli lebih lama memenuhi kartu");
  }
  await region.getByRole("tab", { name: /1 bulan\+/ }).click();
  check("tab 1 bulan+: pelanggan >= 30 hari", (await rowOf("UJI Kartu 45").count()) === 1 || (await region.locator("li").count()) === 5);
  check("Lihat semua: ke halaman Pelanggan dengan segmen", ((await region.getByRole("link", { name: /Lihat semua/ }).getAttribute("href")) ?? "").startsWith("/barber/pelanggan?segmen=belum_balik"));
  await ks.screenshot({ path: out("pelanggan/dashboard-kasir-390.png"), fullPage: true });

  // ---------- Super Admin and admin kost dashboards ----------
  await sa.goto(BASE + "/dashboard");
  await sa.waitForLoadState("networkidle");
  check("Super Admin: kartu tampil di dashboard", (await sa.getByRole("region", { name: "Pelanggan belum balik" }).count()) === 1);
  const kost = await login(creds.kost);
  await kost.goto(BASE + "/dashboard");
  await kost.waitForLoadState("networkidle");
  check("admin kost: kartu tidak tampil di dashboard", !(await kost.textContent("main")).includes("Pelanggan belum balik"));
} finally {
  await setAccounts(sa, "Nonaktifkan");
  for (const k of ["kasir", "kost"]) check(`akun uji ${k} dinonaktifkan lagi`, (await card(sa, creds[k].email).textContent()).includes("Aktifkan"));
  await browser.close();
}

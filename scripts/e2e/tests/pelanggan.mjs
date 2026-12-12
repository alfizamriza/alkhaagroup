// CRM pelanggan in the browser (migration 20261214): kasir picks or quickly adds a customer (cash and
// QRIS Midtrans stub), old name-only transactions still work, customer list / detail, WhatsApp reminder
// (wa.me is intercepted, nothing leaves the machine), 14-day block, opt-out, Super Admin settings,
// templates, export, dashboard card, and no access for admin kost. Test rows start with "UJI".
import { BASE, SA, creds, check, pathOf, db, launchBrowser, dialogGone, waitText, out } from "../lib.mjs";
import { startMidtransStub, STUB_URL } from "../midtrans-stub.mjs";

const stub = await startMidtransStub();
const stubSet = (body) => fetch(`${STUB_URL}/__set`, { method: "POST", body: JSON.stringify(body) }).then((r) => r.json());
const sdb = await db(SA);
const must = (r, label) => {
  if (r.error) throw new Error(`${label}: ${r.error.message}`);
  return r.data;
};

const browser = await launchBrowser();
async function login(c, viewport = { width: 390, height: 844 }) {
  const ctx = await browser.newContext({ viewport });
  // WhatsApp links never leave the test machine.
  await ctx.route(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>wa</title>wa" }));
  const p = await ctx.newPage();
  await p.goto(BASE + "/login");
  await p.fill("#email", c.email);
  await p.fill("#password", c.password);
  await p.click("button[type=submit]");
  await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 }).catch(() => {});
  await p.waitForLoadState("networkidle");
  return p;
}
const go = async (p, path) => {
  await p.goto(BASE + path);
  await p.waitForLoadState("networkidle");
  return pathOf(p);
};
const card = (p, text) => p.locator("article", { hasText: text });
async function setAccounts(sa, button) {
  await go(sa, "/pengaturan/akun");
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
  const pmCash = must(await sdb.from("payment_methods").select("id, name").eq("is_active", true).eq("requires_proof", false).is("gateway", null).order("name").limit(1).single(), "pm");
  must(await sdb.from("barbers").insert({ name: "UJI CRM", commission_type: "persen", commission_value: 40 }).select("id").single(), "barber");

  // ---------- kasir (phone): quick add + pick, cash ----------
  const ks = await login(creds.kasir);
  const services = ks.locator("section[aria-labelledby=pilih-layanan]");
  const cart = ks.locator("#keranjang");
  async function fillCart(method) {
    await ks.getByRole("radio", { name: "UJI CRM" }).click();
    await services.getByRole("button", { name: "Haircut", exact: true }).click();
    await services.getByRole("button", { name: /^Tambah TRJ Cut(,|$)/ }).click();
    await cart.getByRole("button", { name: method, exact: true }).click();
  }
  const lastTrx = async () => (await sdb.from("barber_transactions").select("id, customer_id, customer_name, total").eq("created_by", kdb.uid).order("created_at", { ascending: false }).limit(1).maybeSingle()).data;
  async function saveCash() {
    const before = (await lastTrx())?.id;
    await cart.getByRole("button", { name: "Simpan Transaksi" }).click();
    await waitText(ks, "#keranjang [role=status]", "tersimpan", 15000);
    const t = await lastTrx();
    return t && t.id !== before ? t : null;
  }

  await go(ks, "/barber/kasir");
  await fillCart(pmCash.name);
  await cart.getByRole("button", { name: "Tambah pelanggan baru" }).click();
  const dlg = ks.locator("dialog[open]");
  await dlg.getByLabel("Nama pelanggan").fill("UJI Rina");
  await dlg.getByLabel("Nomor WhatsApp").fill("0812 9999 0201");
  await dlg.getByRole("checkbox").check();
  await dlg.getByRole("button", { name: "Tambah pelanggan" }).click();
  await dialogGone(ks);
  check("kasir: tambah pelanggan cepat lalu langsung terpilih", (await cart.textContent()).includes("UJI Rina") && (await cart.textContent()).includes("0812-9999-0201"));
  const rina = (await sdb.from("customers").select("id, phone, marketing_consent, created_by").eq("name", "UJI Rina").single()).data;
  check("pelanggan baru: nomor dinormalkan, persetujuan, dibuat oleh kasir", rina?.phone === "6281299990201" && rina.marketing_consent === true && rina.created_by === kdb.uid, JSON.stringify(rina));
  const t1 = await saveCash();
  check("transaksi tunai tersimpan dengan customer_id dan nama pelanggan", t1?.customer_id === rina?.id && t1?.customer_name === "UJI Rina", JSON.stringify(t1));
  check("setelah simpan: pelanggan dilepas dari keranjang", !(await cart.textContent()).includes("0812-9999-0201"));

  // duplicate number from the quick form
  await cart.getByRole("button", { name: "Tambah pelanggan baru" }).click();
  await dlg.getByLabel("Nama pelanggan").fill("UJI Kembar");
  await dlg.getByLabel("Nomor WhatsApp").fill("+62 812-9999-0201");
  await dlg.getByRole("button", { name: "Tambah pelanggan" }).click();
  await waitText(ks, "dialog[open]", "sudah terdaftar", 10000);
  check("nomor yang sama (format +62) ditolak dengan pesan jelas", (await dlg.textContent()).includes("Nomor ini sudah terdaftar"));
  await dlg.getByRole("button", { name: "Tutup" }).click();
  await dialogGone(ks);

  // search by number and pick
  await fillCart(pmCash.name);
  await cart.getByLabel("Pelanggan (opsional)").fill("0812999902");
  const option = cart.getByRole("option").filter({ hasText: "UJI Rina" });
  await option.waitFor({ timeout: 10000 }).catch(() => {});
  check("autocomplete: cari dengan nomor 08xx menemukan pelanggan", (await option.count()) === 1);
  await option.getByRole("button").click();
  const t2 = await saveCash();
  check("transaksi kedua tercatat untuk pelanggan yang dipilih", t2?.customer_id === rina?.id, JSON.stringify(t2));

  // old behaviour: just a name
  await fillCart(pmCash.name);
  await cart.getByLabel("Pelanggan (opsional)").fill("UJI Tanpa Data");
  const t3 = await saveCash();
  check("tanpa memilih pelanggan: transaksi tetap jalan (nama saja, customer_id kosong)", t3?.customer_name === "UJI Tanpa Data" && t3?.customer_id === null, JSON.stringify(t3));

  // ---------- QRIS (Midtrans stub) with a customer: stored on the order, used at finalize ----------
  const midtransMethod = (await sdb.from("payment_methods").select("name").eq("gateway", "midtrans").eq("is_active", true).maybeSingle()).data;
  if (midtransMethod) {
    await fillCart(midtransMethod.name);
    await cart.getByLabel("Pelanggan (opsional)").fill("UJI Rin");
    await cart.getByRole("option").filter({ hasText: "UJI Rina" }).getByRole("button").click();
    await cart.getByRole("button", { name: /^Buat QRIS/ }).click();
    await ks.locator("dialog[open]").waitFor({ timeout: 20000 }).catch(() => {});
    const order = (await sdb.from("midtrans_payments").select("order_id, customer_id, customer_name").eq("created_by", kdb.uid).order("created_at", { ascending: false }).limit(1).maybeSingle()).data;
    check("QRIS: pelanggan tersimpan di baris order", order?.customer_id === rina?.id && order?.customer_name === null, JSON.stringify(order));
    await stubSet({ order_id: order.order_id, transaction_status: "settlement" });
    await waitText(ks, "dialog[open]", "Transaksi tersimpan", 20000);
    const paid = (await sdb.from("midtrans_payments").select("transaction_id").eq("order_id", order.order_id).single()).data;
    const t4 = paid?.transaction_id ? (await sdb.from("barber_transactions").select("customer_id, customer_name").eq("id", paid.transaction_id).single()).data : null;
    check("QRIS lunas: transaksi tercatat untuk pelanggan (dari baris order)", t4?.customer_id === rina?.id && t4?.customer_name === "UJI Rina", JSON.stringify(t4));
    await ks.locator("dialog[open]").getByRole("button", { name: "Tutup" }).first().click();
    await dialogGone(ks);
  } else {
    check("QRIS Midtrans aktif untuk uji pelanggan", false, "metode midtrans tidak aktif");
  }

  // ---------- customer list and detail (kasir) ----------
  await go(ks, "/barber/pelanggan?q=UJI+Rina");
  const listCard = ks.locator("main ul li", { hasText: "UJI Rina" });
  const visits = midtransMethod ? "3×" : "2×";
  check("daftar: cari nama, kartu dengan jumlah kunjungan dan status", (await listCard.count()) === 1 && (await listCard.textContent()).includes(visits) && (await listCard.textContent()).includes("Bisa dihubungi"), await listCard.textContent().catch(() => ""));
  await ks.screenshot({ path: out("pelanggan/daftar-390.png"), fullPage: true });
  await listCard.getByRole("link").click();
  await ks.waitForURL(/\/barber\/pelanggan\/[0-9a-f-]{36}$/, { timeout: 15000 }).catch(() => {});
  await ks.waitForLoadState("networkidle");
  const main = ks.locator("main");
  check("detail: statistik dan riwayat kunjungan", (await main.textContent()).includes(visits) && (await ks.locator("section[aria-labelledby=riwayat-kunjungan] li").count()) === (midtransMethod ? 3 : 2));
  check("detail kasir: tanpa tombol hapus pelanggan", (await ks.getByRole("button", { name: "Hapus pelanggan" }).count()) === 0);

  // ---------- reminder: preview, wa.me link, recorded, 14-day block ----------
  const panel = ks.locator("section[aria-labelledby=ingatkan]");
  const preview = await panel.locator("[aria-live=polite]").textContent();
  check("pratinjau pesan terisi nama pelanggan", preview.includes("UJI Rina") && !preview.includes("{nama}"), preview);
  const [popup] = await Promise.all([ks.context().waitForEvent("page", { timeout: 15000 }), panel.getByRole("button", { name: "Buka WhatsApp" }).click()]);
  await popup.waitForURL(/wa\.me/, { timeout: 15000 }).catch(() => {});
  const wa = new URL(popup.url());
  check("WhatsApp dibuka ke wa.me/62… dengan teks ter-encode", wa.host === "wa.me" && wa.pathname === "/6281299990201" && (wa.searchParams.get("text") ?? "").includes("UJI Rina"), popup.url().slice(0, 60));
  await popup.close();
  const rem = (await sdb.from("customer_reminders").select("sent_by, message_text, template_id").eq("customer_id", rina.id)).data ?? [];
  check("pengingat tercatat (oleh kasir, teks sama dengan pratinjau)", rem.length === 1 && rem[0].sent_by === kdb.uid && rem[0].message_text === preview.trim(), JSON.stringify(rem.map((r) => r.sent_by)));
  await ks.waitForLoadState("networkidle");
  await waitText(ks, "section[aria-labelledby=ingatkan]", "hari lagi", 10000);
  check("jeda 14 hari: tombol nonaktif dengan alasan", (await panel.getByRole("button", { name: "Buka WhatsApp" }).isDisabled()) && (await panel.textContent()).includes("14 hari lagi"));
  check("riwayat pengingat tampil", (await ks.locator("section[aria-labelledby=riwayat-pengingat] li").count()) === 1);

  // ---------- opt-out ----------
  await ks.getByRole("button", { name: "Tidak mau dihubungi" }).click();
  await ks.locator("dialog[open]").getByRole("button", { name: "Ya, simpan" }).click();
  await dialogGone(ks);
  await waitText(ks, "section[aria-labelledby=data-pelanggan]", "Tidak mau dihubungi sejak", 10000);
  const after = (await sdb.from("customers").select("marketing_consent, opt_out_at").eq("id", rina.id).single()).data;
  check("opt-out: tersimpan, persetujuan dicabut", after?.marketing_consent === false && !!after?.opt_out_at);
  check("opt-out: tombol WhatsApp nonaktif", (await panel.getByRole("button", { name: "Buka WhatsApp" }).isDisabled()) && (await panel.textContent()).includes("Tidak mau dihubungi"));
  await go(ks, "/barber/pelanggan?segmen=belum_balik&hari=60");
  check("segmen: halaman memuat dengan pilihan 30/45/60 hari", (await ks.getByRole("navigation", { name: "Lama tidak datang" }).textContent()).includes("60 hari"));
  await ks.screenshot({ path: out("pelanggan/detail-390.png"), fullPage: true });

  // ---------- admin kost: no page ----------
  const ko = await login(creds.kost);
  check("admin kost: /barber/pelanggan dialihkan", (await go(ko, "/barber/pelanggan")) !== "/barber/pelanggan");
  const koExport = await ko.request.get(BASE + "/api/pelanggan/excel");
  check("admin kost: export ditolak (403)", koExport.status() === 403, String(koExport.status()));
  const ksExport = await ks.request.get(BASE + "/api/pelanggan/excel");
  check("kasir: export ditolak (403)", ksExport.status() === 403, String(ksExport.status()));

  // ---------- Super Admin: templates, thresholds, export, dashboard, delete ----------
  await go(sa, "/pengaturan/template-pesan");
  await sa.getByRole("button", { name: "Tambah Template" }).click();
  const sdlg = sa.locator("dialog[open]");
  await sdlg.getByLabel("Nama template").fill("UJI Template UI");
  await sdlg.getByLabel("Isi pesan").fill("Halo {nama}, {salah}");
  await sdlg.locator("button[type=submit]").click();
  await waitText(sa, "dialog[open]", "Variabel tidak dikenal", 10000);
  check("template: variabel tidak dikenal ditolak", (await sdlg.textContent()).includes("{salah}"));
  await sdlg.getByLabel("Isi pesan").fill("Halo {nama}, sudah {hari} hari. Balas STOP jika tidak ingin menerima pesan seperti ini.");
  await sdlg.locator("button[type=submit]").click();
  await dialogGone(sa);
  check("template: Super Admin menambah template", !!(await sdb.from("message_templates").select("id").eq("name", "UJI Template UI").maybeSingle()).data);

  await go(sa, "/pengaturan/pelanggan");
  await sa.getByLabel("Belum balik setelah (hari)").fill("45");
  await sa.getByRole("button", { name: "Simpan pengaturan" }).click();
  await waitText(sa, "main", "disimpan", 10000);
  const setting = (await sdb.from("app_settings").select("value").eq("key", "crm_winback_days").single()).data;
  check("pengaturan: ambang belum balik disimpan (45)", Number(setting?.value) === 45);
  await go(sa, "/dashboard");
  check("dashboard Super Admin: kartu pelanggan belum balik > 45 hari", (await sa.textContent("main")).includes("pelanggan belum balik > 45 hari"));

  const exp = await sa.request.get(BASE + "/api/pelanggan/excel?q=UJI");
  check("export Excel Super Admin (200, xlsx)", exp.status() === 200 && (exp.headers()["content-type"] ?? "").includes("spreadsheetml") && (await exp.body()).length > 1000, String(exp.status()));

  await go(sa, `/barber/pelanggan/${rina.id}`);
  await sa.getByRole("button", { name: "Hapus pelanggan" }).click();
  await sa.locator("dialog[open]").getByRole("button", { name: "Ya, hapus" }).click();
  await sa.waitForURL((u) => u.pathname === "/barber/pelanggan", { timeout: 15000 }).catch(() => {});
  const gone = (await sdb.from("customers").select("id").eq("id", rina.id)).data;
  const keep = (await sdb.from("barber_transactions").select("customer_id, customer_name").eq("id", t1.id).single()).data;
  check("Super Admin: hapus pelanggan, transaksi tetap dengan nama", gone?.length === 0 && keep?.customer_id === null && keep?.customer_name === "UJI Rina");
} finally {
  await setAccounts(sa, "Nonaktifkan");
  for (const k of ["kasir", "kost"]) check(`akun uji ${k} dinonaktifkan lagi`, (await card(sa, creds[k].email).textContent()).includes("Aktifkan"));
  await browser.close();
  await stub.close?.();
}

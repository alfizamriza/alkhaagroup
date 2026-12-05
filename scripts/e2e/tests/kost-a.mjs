import { BASE, SA, creds, check, pathOf, db, launchBrowser, out } from "../lib.mjs";
import fs from "node:fs";

const sdb = await db(SA);
const jkt = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
const today = jkt(), daysAgo = (n) => jkt(new Date(Date.now() - n * 86400000));
const denied = (r) => !!r.error || (Array.isArray(r.data) && r.data.length === 0);
const fx = (n) => out("fixtures/" + n);
fs.writeFileSync(fx("perjanjian.pdf"), "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
fs.writeFileSync(fx("besar.pdf"), Buffer.alloc(11 * 1024 * 1024, 32));
fs.writeFileSync(fx("catatan.txt"), "bukan dokumen");

const browser = await launchBrowser();
{ const p = await browser.newPage({ viewport: { width: 900, height: 600 } }); await p.setContent("<div style='width:900px;height:600px;background:linear-gradient(45deg,#c8f03c,#0f0f0f)'>KTP UJI</div>"); await p.screenshot({ path: fx("ktp.png") }); await p.close(); }

async function login(c, viewport = { width: 390, height: 844 }) {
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
  await p.waitForFunction(() => { const b = document.querySelector("dialog[open] button[type=submit]"); return !b || !/…/.test(b.textContent); }, null, { timeout: 15000 });
  await p.waitForLoadState("networkidle"); await p.waitForTimeout(600);
}
const card = (p, text) => p.locator("article", { hasText: text });
const sa = await login(SA, { width: 1280, height: 1000 });
await go(sa, "/pengaturan/akun");
for (const k of ["kasir", "kost"]) {
  const b = card(sa, creds[k].email).getByRole("button", { name: "Aktifkan", exact: true });
  if (await b.count()) { await b.click(); await submit(sa); }
}
const kdb = await db(creds.kost), cdb = await db(creds.kasir);

// ---------- real rooms (counts below are relative to them) ----------
const realRooms = (await sdb.from("rooms").select("status").eq("is_active", true)).data;
const realBy = (s) => realRooms.filter((r) => r.status === s).length;

// ---------- empty state ----------
const ko = await login(creds.kost);
check("admin kost: login diarahkan ke /kost", pathOf(ko) === "/kost", pathOf(ko));
if (realRooms.length === 0) check("denah kosong: pesan 'Belum ada kamar aktif'", (await ko.textContent("main")).includes("Belum ada kamar aktif"));
else console.log(`info  ada ${realRooms.length} kamar aktif asli; cek denah kosong dilewati`);

// ---------- setup rooms (Super Admin, DB) ----------
const typeId = (await sdb.from("room_types").select("id").limit(1).single()).data?.id ?? null;
const R = {};
const defs = [["UJ21", 2], ["UJ22", 2], ["UJ23", 2], ["UJ24", 2], ["UJ25", 2], ["UJ26", 2], ["UJ11", 1], ["UJ12", 1]];
for (const [n, floor] of defs) {
  const r = await sdb.from("rooms").insert({ room_number: n, floor, sort_order: 900 + defs.findIndex((d) => d[0] === n), price: 900000, price_period: "bulanan", room_type_id: typeId, description: "UJI", status: n === "UJ12" ? "perbaikan" : "kosong" }).select("id").single();
  if (r.error) throw new Error(`room ${n}: ${r.error.message}`);
  R[n] = r.data.id;
}
check("setup: 8 kamar UJI (6 lantai 2, 2 lantai 1, UJ12 perbaikan)", Object.keys(R).length === 8);
const room = async (n) => (await sdb.from("rooms").select("status").eq("id", R[n]).single()).data.status;

// ---------- map (phone 390px) ----------
await go(ko, "/kost");
const h2 = await ko.locator("main h2").allTextContents();
check("denah: Lantai 2 di atas, Lantai 1 di bawah", h2.indexOf("Lantai 2") > -1 && h2.indexOf("Lantai 2") < h2.indexOf("Lantai 1"), h2.join(","));
const f2 = ko.locator("section[aria-labelledby='lantai-2'] li a");
const boxes = await Promise.all((await f2.all()).map((l) => l.boundingBox()));
check("denah: 5 kamar per baris di HP (kamar ke-6 turun baris)", boxes.length === 6 && boxes.slice(0, 5).every((b) => Math.abs(b.y - boxes[0].y) < 1) && boxes[5].y > boxes[0].y + 10, boxes.map((b) => Math.round(b.y)).join(","));
check("denah: tinggi area ketuk kartu >= 56px", boxes.every((b) => b.height >= 56), boxes.map((b) => Math.round(b.height)).join(","));
check("denah: lebar kartu muat di layar 390px", boxes.every((b) => b.x >= 0 && b.x + b.width <= 390));
const sumText = await ko.textContent("header");
const [nT, nK, nP] = [realBy("terisi"), 7 + realBy("kosong"), 1 + realBy("perbaikan")];
const shows = (n, label) => new RegExp(`(^|\\D)${n}\\s*${label}`).test(sumText);
check(`ringkasan: ${nT} terisi, ${nK} kosong, ${nP} perbaikan (kamar UJI + asli), 0 telat`, shows(nT, "Terisi") && shows(nK, "Kosong") && shows(nP, "Perbaikan") && shows(0, "Tagihan telat"), sumText.replace(/\s+/g, " "));
const lbl12 = await ko.locator(`a[href='/kost/kamar/${R.UJ12}']`).getAttribute("aria-label");
check("denah: label aksesibel kamar perbaikan", lbl12 === "Kamar UJ12, Perbaikan", lbl12);
check("denah: titik status berwarna (danger) di kamar perbaikan", (await ko.locator(`a[href='/kost/kamar/${R.UJ12}'] span.bg-danger`).count()) === 1);

// ---------- perbaikan room: cannot add ----------
await Promise.all([ko.waitForURL(`**/kost/kamar/${R.UJ12}`), ko.click(`a[href='/kost/kamar/${R.UJ12}']`)]); await ko.waitForLoadState("networkidle");
check("kamar perbaikan: tidak ada tombol Tambah penghuni", (await ko.getByRole("button", { name: "Tambah penghuni" }).count()) === 0 && (await ko.textContent("main")).includes("sedang perbaikan"));

// ---------- add tenant (validation, then success) ----------
await go(ko, `/kost/kamar/${R.UJ11}`);
await ko.getByRole("button", { name: "Tambah penghuni" }).click();
await ko.fill("#t-full_name", "");
await ko.fill("#t-start_date", today); await ko.fill("#t-end_date", daysAgo(3));
await submit(ko);
check("validasi: nama kosong dan selesai < mulai ditolak (form tetap terbuka)", (await ko.locator("#t-full_name[aria-invalid=true]").count()) === 1 && (await ko.textContent("dialog[open]")).includes("tidak boleh sebelum tanggal mulai"));
const LONG = "UJI Penghuni Bernama Sangat Panjang Sekali";
await ko.fill("#t-full_name", LONG);
await ko.fill("#t-phone", "0812 3456 7890");
await ko.fill("#t-start_date", daysAgo(60)); await ko.fill("#t-end_date", "");
await ko.fill("#t-deposit", "500000");
await ko.fill("#t-notes", "UJI catatan");
await submit(ko);
const ten1 = (await sdb.from("tenants").select("*").eq("room_id", R.UJ11).eq("status", "aktif").maybeSingle()).data;
check("tambah penghuni: tersimpan aktif dengan deposit 500.000", !!ten1 && Number(ten1.deposit) === 500000 && ten1.phone === "0812 3456 7890" && ten1.start_date === daysAgo(60), JSON.stringify(ten1)?.slice(0, 160));
check("tambah penghuni: created_by = admin kost", ten1?.created_by === kdb.uid);
check("trigger: kamar UJ11 menjadi terisi", (await room("UJ11")) === "terisi");
check("UI: pesan sukses + panel penghuni tampil", (await ko.textContent("main")).includes("Kamar kini terisi") && (await ko.textContent("main")).includes(LONG));

// ---------- map shows tenant, truncated ----------
await go(ko, "/kost");
const a11 = ko.locator(`a[href='/kost/kamar/${R.UJ11}']`);
const nameSpan = a11.locator("span").last();
const trunc = await nameSpan.evaluate((e) => ({ over: e.scrollWidth > e.clientWidth, ov: getComputedStyle(e).textOverflow, ws: getComputedStyle(e).whiteSpace }));
check("denah: nama panjang dipotong rapi (ellipsis, 1 baris)", trunc.over && trunc.ov === "ellipsis" && trunc.ws === "nowrap", JSON.stringify(trunc));
check("denah: titik hijau (ok) di kamar terisi", (await a11.locator("span.bg-ok").count()) === 1);
check("ringkasan: 1 terisi", /1\s*Terisi/.test(await ko.textContent("header")));

// ---------- overdue marker ----------
const inv = await sdb.from("rent_invoices").insert({ tenant_id: ten1.id, room_id: R.UJ11, period_start: daysAgo(60), period_end: daysAgo(31), amount: 900000, due_date: daysAgo(5), notes: "UJI" }).select("id").single();
check("setup: tagihan telat UJI dibuat (Super Admin)", !inv.error, inv.error?.message);
await go(ko, "/kost");
check("denah: kamar dengan tagihan telat berwarna lime + titik warn", (await a11.getAttribute("class")).includes("bg-accent") && (await a11.locator("span.bg-warn").count()) === 1 && (await a11.getAttribute("aria-label")).includes("tagihan telat"));
check("ringkasan: 1 tagihan telat", /1\s*Tagihan telat/.test(await ko.textContent("header")));
// Direct delete is rejected by guard_correction since migration 20261210; use the correction path.
check("setup: tagihan telat UJI dihapus lewat koreksi", !(await sdb.rpc("correct_delete_rent_invoice", { p_id: inv.data.id, p_reason: "UJI hapus tagihan uji" })).error);

// ---------- edit ----------
await a11.click(); await ko.waitForLoadState("networkidle");
await ko.getByRole("button", { name: "Ubah" }).click();
await ko.fill("#t-phone", "081299990000"); await ko.fill("#t-deposit", "750000"); await ko.fill("#t-end_date", daysAgo(-300));
await submit(ko);
const ten1b = (await sdb.from("tenants").select("phone, deposit, end_date, room_id, status").eq("id", ten1.id).single()).data;
check("ubah penghuni: telepon, deposit, rencana selesai tersimpan", ten1b.phone === "081299990000" && Number(ten1b.deposit) === 750000 && ten1b.end_date === daysAgo(-300) && ten1b.status === "aktif", JSON.stringify(ten1b));
check("UI: pesan 'Data penghuni diperbarui.'", (await ko.textContent("main")).includes("Data penghuni diperbarui."));

// ---------- documents ----------
const fileInput = ko.locator("input[aria-label='Pilih file dokumen']");
const waitNotice = async (t) => { await ko.waitForFunction((t) => document.querySelector("main").textContent.includes(t), t, { timeout: 30000 }); await ko.waitForLoadState("networkidle"); await ko.waitForTimeout(600); };
await fileInput.setInputFiles(fx("catatan.txt"));
await waitNotice("Format harus JPG, PNG, WebP, atau PDF.");
check("dokumen: file .txt ditolak", true);
await fileInput.setInputFiles(fx("besar.pdf"));
await waitNotice("Ukuran file maksimal 10 MB.");
check("dokumen: PDF > 10 MB ditolak", true);
await fileInput.setInputFiles(fx("ktp.png"));
await waitNotice("KTP diunggah.");
await ko.getByRole("button", { name: "Perjanjian sewa", exact: true }).click();
await fileInput.setInputFiles(fx("perjanjian.pdf"));
await waitNotice("Perjanjian sewa diunggah.");
const docs = (await sdb.from("media_files").select("*").eq("ref_table", "tenants").eq("ref_id", ten1.id).order("created_at")).data;
const re = new RegExp(`^kost/docs/${ten1.id}/[0-9a-f-]{36}\\.(webp|pdf)$`);
check("dokumen: 2 baris media_files (KTP webp, Perjanjian pdf)", docs.length === 2 && docs[0].storage_path.endsWith(".webp") && docs[0].caption === "KTP" && docs[1].storage_path.endsWith(".pdf") && docs[1].caption === "Perjanjian sewa", docs.map((d) => d.storage_path).join(" | "));
check("dokumen: path kost/docs/{tenantId}/{uuid}, business kost, uploaded_by admin kost", docs.every((d) => re.test(d.storage_path) && d.business === "kost" && d.uploaded_by === kdb.uid && d.kind === "dokumen"));
const ktpPng = fs.statSync(fx("ktp.png")).size;
const ktpObj = (await sdb.storage.from("media").download(docs[0].storage_path)).data;
check("dokumen: foto dikompres ke WebP", ktpObj?.type === "image/webp", `${ktpObj?.type} ${ktpObj?.size}B (png ${ktpPng}B)`);
const hrefK = await ko.locator("a[aria-label='Buka KTP']").getAttribute("href");
const hrefP = await ko.locator("a[aria-label='Buka Perjanjian sewa']").getAttribute("href");
const rk = await fetch(hrefK), rp = await fetch(hrefP);
check("dokumen: signed URL KTP bisa dibuka (200, image/webp)", rk.status === 200 && rk.headers.get("content-type") === "image/webp", `${rk.status} ${rk.headers.get("content-type")}`);
check("dokumen: signed URL PDF bisa dibuka (200, application/pdf)", rp.status === 200 && rp.headers.get("content-type") === "application/pdf", `${rp.status} ${rp.headers.get("content-type")}`);
check("dokumen: signed URL berumur pendek (exp 300 detik)", (() => { const t = JSON.parse(Buffer.from(new URL(hrefK).searchParams.get("token").split(".")[1], "base64url")); return t.exp - t.iat === 300; })());
check("dokumen: admin kost tidak melihat tombol hapus", (await ko.locator("button[aria-label^='Hapus']").count()) === 0);
check("dokumen: thumbnail gambar tampil", (await ko.locator("main img[alt='KTP']").evaluate((i) => i.complete && i.naturalWidth > 0)));

// ---------- end tenant ----------
await ko.getByRole("button", { name: "Akhiri penghuni" }).click();
await ko.fill("#e-end_date", daysAgo(-1)); await submit(ko);
check("akhiri: tanggal masa depan ditolak", (await ko.textContent("dialog[open]")).includes("tidak boleh di masa depan") && (await room("UJ11")) === "terisi");
await ko.fill("#e-end_date", today); await submit(ko);
const ten1c = (await sdb.from("tenants").select("status, end_date").eq("id", ten1.id).single()).data;
check("akhiri: status selesai + end_date hari ini", ten1c.status === "selesai" && ten1c.end_date === today, JSON.stringify(ten1c));
check("trigger: kamar UJ11 kembali kosong", (await room("UJ11")) === "kosong");
const main = await ko.textContent("main");
check("UI: riwayat penghuni memuat penghuni lama + tombol Tambah penghuni muncul", main.includes("Riwayat penghuni") && main.includes(LONG) && (await ko.getByRole("button", { name: "Tambah penghuni" }).count()) === 1);
await Promise.all([ko.waitForURL(`**/kost/penghuni/${ten1.id}`), ko.click(`a[href='/kost/penghuni/${ten1.id}']`)]); await ko.waitForLoadState("networkidle");
check("penghuni lama: halaman detail, status Selesai, tanpa Ubah/Akhiri, dokumen tetap ada", pathOf(ko) === `/kost/penghuni/${ten1.id}` && (await ko.textContent("main")).includes("Selesai") && (await ko.getByRole("button", { name: "Ubah" }).count()) === 0 && (await ko.locator("a[aria-label^='Buka']").count()) === 2);

// second tenant in the same room (history), directly as admin kost
const ten2 = await kdb.from("tenants").insert({ room_id: R.UJ11, full_name: "UJI Penghuni Kedua", start_date: today }).select("id").single();
check("penghuni baru di kamar yang sama setelah diakhiri", !ten2.error && (await room("UJ11")) === "terisi", ten2.error?.message);

// ---------- guard + RLS as admin kost ----------
let r;
r = await kdb.from("tenants").insert({ room_id: R.UJ11, full_name: "UJI Dobel", start_date: today }).select("id");
check("guard: tambah ke kamar terisi ditolak", denied(r), r.error?.message);
r = await kdb.from("tenants").insert({ room_id: R.UJ12, full_name: "UJI Perbaikan", start_date: today }).select("id");
check("guard: tambah ke kamar perbaikan ditolak", denied(r), r.error?.message);
r = await kdb.from("tenants").insert({ room_id: R.UJ21, full_name: "UJI Selesai", start_date: daysAgo(5), end_date: today, status: "selesai" }).select("id");
check("guard: insert langsung berstatus selesai ditolak", denied(r), r.error?.message);
r = await kdb.from("tenants").insert({ room_id: R.UJ21, full_name: "UJI Spoof", start_date: today, created_by: sdb.uid }).select("id");
check("RLS: created_by palsu ditolak", denied(r), r.error?.message);
r = await kdb.from("tenants").update({ room_id: R.UJ22 }).eq("id", ten2.data.id).select("id");
check("guard: pindah kamar ditolak", denied(r) && (await room("UJ22")) === "kosong", r.error?.message);
r = await kdb.from("tenants").update({ status: "aktif", end_date: null }).eq("id", ten1.id).select("id");
check("guard: penghuni selesai tidak bisa diaktifkan lagi", denied(r), r.error?.message);
r = await kdb.from("tenants").update({ status: "selesai" }).eq("id", ten2.data.id).select("id");
check("constraint: selesai tanpa end_date ditolak", denied(r) && (await room("UJ11")) === "terisi", r.error?.message);
r = await kdb.from("rooms").update({ status: "kosong" }).eq("id", R.UJ11).select("id");
check("RLS: admin kost tidak bisa ubah status kamar langsung", denied(r) && (await room("UJ11")) === "terisi", r.error?.message);
r = await kdb.from("tenants").delete().eq("id", ten1.id).select("id");
check("RLS: admin kost tidak bisa menghapus penghuni", denied(r) && !!(await sdb.from("tenants").select("id").eq("id", ten1.id).maybeSingle()).data);
r = await kdb.from("media_files").delete().eq("id", docs[1].id).select("id");
check("RLS: admin kost tidak bisa menghapus baris media_files", denied(r) && !!(await sdb.from("media_files").select("id").eq("id", docs[1].id).maybeSingle()).data);
r = await kdb.storage.from("media").remove([docs[1].storage_path]);
check("RLS: admin kost tidak bisa menghapus file storage", !!(await sdb.storage.from("media").download(docs[1].storage_path)).data, `removed=${r.data?.length ?? 0}`);
r = await kdb.storage.from("media").upload(`barber/receipts/${kdb.uid}/x.webp`, new Blob(["x"]), { contentType: "image/webp" });
check("storage: admin kost tidak bisa unggah ke barber/", !!r.error, r.error?.message);
r = await kdb.from("media_files").insert({ business: "kost", ref_table: "tenants", ref_id: ten1.id, storage_path: "barber/proofs/x.webp" }).select("id");
check("RLS: admin kost tidak bisa daftarkan media_files berpath barber/", denied(r), r.error?.message);
r = await kdb.from("media_files").insert({ business: "barber", storage_path: "kost/docs/x.webp" }).select("id");
check("RLS: admin kost tidak bisa daftarkan media_files business barber", denied(r), r.error?.message);

// barber proofs / receipts unreadable for admin kost
const proof = (await sdb.from("barber_transactions").select("proof_path").not("proof_path", "is", null).limit(1).maybeSingle()).data?.proof_path;
const kasirId = (await sdb.from("profiles").select("id").eq("full_name", "Uji Kasir").single()).data.id;
const rcpt = `barber/receipts/${kasirId}/${crypto.randomUUID()}.webp`;
await sdb.storage.from("media").upload(rcpt, fs.readFileSync(fx("ktp.png")), { contentType: "image/webp" });
for (const [label, path] of [["bukti bayar barber", proof], ["nota barber", rcpt]]) {
  if (!path) { check(`(lewati) ${label}: tidak ada file`, true); continue; }
  const dl = await kdb.storage.from("media").download(path);
  const sg = await kdb.storage.from("media").createSignedUrl(path, 60);
  check(`RLS: admin kost tidak bisa unduh/tandatangani ${label}`, !!dl.error && !!sg.error, `${dl.error?.message} / ${sg.error?.message}`);
}
const lst = await kdb.storage.from("media").list("barber/proofs");
check("RLS: admin kost tidak bisa melihat daftar folder barber/", (lst.data ?? []).length === 0);
r = await kdb.from("barber_transactions").select("id");
check("RLS: admin kost tidak bisa membaca transaksi barber", denied(r));

// ---------- kasir denied ----------
const ks = await login(creds.kasir, { width: 1024, height: 1366 });
for (const p of ["/kost", `/kost/kamar/${R.UJ11}`, `/kost/penghuni/${ten1.id}`]) {
  const at = await go(ks, p);
  check(`kasir: ${p.replace(/[0-9a-f-]{36}/, "{id}")} dialihkan`, !at.startsWith("/kost"), at);
}
for (const t of ["tenants", "rooms", "v_room_map", "rent_invoices"]) {
  r = await cdb.from(t).select("*").limit(5);
  check(`RLS: kasir tidak bisa membaca ${t}`, denied(r), r.error?.message);
}
r = await cdb.from("media_files").select("id").eq("ref_table", "tenants");
check("RLS: kasir tidak bisa membaca media_files dokumen penghuni", denied(r));
for (const d of docs) {
  const dl = await cdb.storage.from("media").download(d.storage_path);
  const sg = await cdb.storage.from("media").createSignedUrl(d.storage_path, 60);
  check(`RLS: kasir tidak bisa unduh/tandatangani ${d.caption}`, !!dl.error && !!sg.error);
}
check("RLS: kasir tidak bisa melihat daftar kost/docs", ((await cdb.storage.from("media").list(`kost/docs/${ten1.id}`)).data ?? []).length === 0);
r = await cdb.storage.from("media").upload(`kost/docs/${ten1.id}/${crypto.randomUUID()}.webp`, new Blob(["x"]), { contentType: "image/webp" });
check("storage: kasir tidak bisa unggah ke kost/", !!r.error, r.error?.message);
r = await cdb.from("tenants").insert({ room_id: R.UJ22, full_name: "UJI Kasir", start_date: today }).select("id");
check("RLS: kasir tidak bisa menambah penghuni", denied(r));
check("RLS: kasir masih bisa membaca file barber miliknya (fitur barber aman)", !(await cdb.storage.from("media").download(rcpt)).error);
await sdb.storage.from("media").remove([rcpt]);

// ---------- Super Admin ----------
await go(sa, "/kost");
check("SA: denah tampil (kamar UJI + asli)", (await sa.locator("main li a").count()) === 8 + realRooms.length);
await go(sa, `/kost/penghuni/${ten1.id}`);
check("SA: tombol hapus dokumen tampil", (await sa.locator("button[aria-label^='Hapus']").count()) === 2);
await sa.getByRole("button", { name: "Hapus KTP" }).click();
check("SA: dialog konfirmasi hapus muncul", (await sa.textContent("dialog[open]")).includes("Hapus dokumen?"));
await sa.locator("dialog[open]").getByRole("button", { name: "Batal" }).click();
check("SA: batal tidak menghapus", !!(await sdb.from("media_files").select("id").eq("id", docs[0].id).maybeSingle()).data);
await sa.getByRole("button", { name: "Hapus KTP" }).click();
await sa.locator("dialog[open]").getByRole("button", { name: "Hapus", exact: true }).click();
await sa.waitForFunction(() => document.querySelector("main").textContent.includes("Dokumen dihapus."), null, { timeout: 15000 });
await sa.waitForLoadState("networkidle"); await sa.waitForTimeout(600);
check("SA: baris media_files KTP terhapus", !(await sdb.from("media_files").select("id").eq("id", docs[0].id).maybeSingle()).data);
// List the folder instead of downloading: a download of a just-deleted object can still be served from cache.
const ktpDir = docs[0].storage_path.slice(0, docs[0].storage_path.lastIndexOf("/"));
const ktpName = docs[0].storage_path.slice(ktpDir.length + 1);
const ktpLeft = ((await sdb.storage.from("media").list(ktpDir)).data ?? []).some((f) => f.name === ktpName);
check("SA: file KTP di storage terhapus", !ktpLeft);
await sa.waitForFunction(() => document.querySelectorAll("a[aria-label^='Buka']").length === 1, null, { timeout: 10000 }).catch(() => {});
check("SA: daftar dokumen tinggal 1", (await sa.locator("a[aria-label^='Buka']").count()) === 1);
const log = (await sdb.from("activity_logs").select("action, user_id, old_data").eq("table_name", "media_files").eq("record_id", docs[0].id).eq("action", "DELETE")).data;
check("log aktivitas: DELETE media_files oleh Super Admin tercatat", log?.length === 1 && log[0].user_id === sdb.uid && log[0].old_data?.storage_path === docs[0].storage_path);

await go(sa, "/pengaturan/akun");
for (const k of ["kasir", "kost"]) {
  await card(sa, creds[k].email).getByRole("button", { name: "Nonaktifkan", exact: true }).click(); await submit(sa);
  check(`akun uji ${k} dinonaktifkan lagi`, (await card(sa, creds[k].email).textContent()).includes("Aktifkan"));
}
await browser.close();

// Tahap 7: PWA (manifest, icons, service worker, offline page, offline banner, installability) and a
// layout audit of every page per role at phone, tablet and desktop width: no horizontal overflow,
// touch targets at least 44 px high, no English UI words. Read-only: creates no data.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { BASE, SA, creds, check, launchBrowser, admin, dialogGone, out } from "../lib.mjs";

// ---------- public PWA files ----------
for (const p of ["/manifest.webmanifest", "/sw.js", "/offline.html", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-maskable-512.png", "/apple-icon.png", "/icon.png"]) {
  const r = await fetch(BASE + p, { redirect: "manual" });
  check(`PWA: ${p} terbuka tanpa login (200)`, r.status === 200, String(r.status));
}
check("PWA: sw.js tidak di-cache browser", ((await fetch(BASE + "/sw.js")).headers.get("cache-control") ?? "").includes("no-cache"));
const manifest = await (await fetch(BASE + "/manifest.webmanifest")).json();
check(
  "PWA: manifest (nama, start_url /, standalone, ikon 192, 512, maskable)",
  manifest.name === "Alkhaa Group" && manifest.start_url === "/" && manifest.display === "standalone" &&
    ["192x192", "512x512"].every((s) => manifest.icons.some((i) => i.sizes === s)) && manifest.icons.some((i) => i.purpose === "maskable"),
);

// ---------- installability, service worker, offline (normal, non-incognito profile) ----------
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "alkhaa-pwa-"));
const pctx = await chromium.launchPersistentContext(profile, {
  channel: process.env.E2E_BROWSER_CHANNEL || "msedge",
  headless: process.env.E2E_HEADLESS !== "false",
  viewport: { width: 390, height: 844 },
});
try {
  const p = pctx.pages()[0] ?? (await pctx.newPage());
  await p.goto(BASE + "/login");
  await p.waitForLoadState("networkidle");
  check("PWA: head memuat manifest, apple-touch-icon, theme-color", await p.evaluate(() => !!document.querySelector("link[rel=manifest]") && !!document.querySelector("link[rel=apple-touch-icon]") && document.querySelector("meta[name=theme-color]")?.content === "#111111"));
  const sw = await p.evaluate(() => Promise.race([navigator.serviceWorker.ready.then((r) => r.active?.scriptURL ?? ""), new Promise((r) => setTimeout(() => r("timeout"), 10000))]));
  check("PWA: service worker aktif", String(sw).endsWith("/sw.js"), String(sw));
  const inst = await (await pctx.newCDPSession(p)).send("Page.getInstallabilityErrors");
  check("PWA: bisa dipasang (tanpa installability error di Chrome)", inst.installabilityErrors.length === 0, JSON.stringify(inst.installabilityErrors));
  await p.fill("#email", SA.email);
  await p.fill("#password", SA.password);
  await p.click("button[type=submit]");
  await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 }).catch(() => {});
  await p.reload();
  await p.waitForLoadState("networkidle");
  await pctx.setOffline(true);
  await p.waitForFunction(() => !navigator.onLine, null, { timeout: 5000 }).catch(() => {});
  check("offline: banner tampil di halaman yang sudah terbuka", (await p.locator("[role=status]", { hasText: "Tidak ada koneksi" }).count()) === 1);
  await p.screenshot({ path: out("tampilan/offline-banner-390.png") });
  await p.goto(BASE + "/kost").catch(() => {});
  check("offline: navigasi baru menampilkan halaman offline", (await p.textContent("body").catch(() => "")).includes("Tidak ada koneksi internet"));
  const cached = await p.evaluate(async () => {
    const urls = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) urls.push(new URL(r.url).pathname);
    return urls.sort();
  });
  check("offline: cache service worker hanya offline.html dan ikon (tanpa data)", JSON.stringify(cached) === JSON.stringify(["/icons/icon-192.png", "/offline.html"]), JSON.stringify(cached));
  await pctx.setOffline(false);
  await Promise.all([p.waitForNavigation({ timeout: 15000 }).catch(() => {}), p.getByRole("button", { name: "Coba lagi" }).click()]);
  await p.waitForLoadState("networkidle");
  check("offline: Coba lagi setelah online membuka halaman asli", new URL(p.url()).pathname === "/kost" && !(await p.textContent("body")).includes("Tidak ada koneksi internet"), p.url());
} finally {
  await pctx.close();
  fs.rmSync(profile, { recursive: true, force: true });
}

// ---------- layout audit per role and width ----------
const s = admin(); // read-only here: ids for the detail pages
const firstId = async (t) => (await s.from(t).select("id").limit(1).maybeSingle()).data?.id;
const [roomId, tenantId, barberId, customerId] = [await firstId("rooms"), await firstId("tenants"), await firstId("barbers"), await firstId("customers")];
const PAGES = {
  sa: [
    "/dashboard", "/barber/kasir", "/barber/transaksi", "/barber/booking", "/barber/pengeluaran", "/barber/galeri", "/barber/pelanggan",
    customerId && `/barber/pelanggan/${customerId}`, "/kost",
    roomId && `/kost/kamar/${roomId}`, tenantId && `/kost/penghuni/${tenantId}`, "/kost/tagihan", "/kost/pengeluaran", "/kost/galeri", "/laporan",
    "/pengaturan", "/pengaturan/akun", "/pengaturan/booking", "/pengaturan/fasilitas", "/pengaturan/kamar", roomId && `/pengaturan/kamar/${roomId}`,
    "/pengaturan/kategori-layanan", "/pengaturan/kategori-pengeluaran", "/pengaturan/layanan", "/pengaturan/log-aktivitas",
    "/pengaturan/metode-pembayaran", "/pengaturan/pelanggan", "/pengaturan/template-pesan", "/pengaturan/stok", "/pengaturan/tagihan-kost", "/pengaturan/tipe-kamar", "/pengaturan/tukang-cukur",
    barberId && `/pengaturan/tukang-cukur/${barberId}`, "/halaman-tidak-ada",
  ].filter(Boolean),
  kasir: ["/dashboard", "/barber/kasir", "/barber/booking", "/barber/pengeluaran", "/barber/galeri", "/barber/pelanggan"],
  kost: ["/dashboard", "/kost", "/kost/tagihan", "/kost/pengeluaran", "/kost/galeri"],
  anon: ["/login", "/booking", "/kamar", "/offline.html"],
};
const WIDTHS = [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1280, height: 900 }];
const ENGLISH = /\b(Loading|Submit|Save|Cancel|Delete|Edit|Search|Previous|Close|Upload|Download|Logout|Log in|Sign in|Sign out|Settings|Required|Error|Success|Failed|Select|Choose|Remove|Confirm|Not found|Back|Next|Filter|Reset|Update|Create|View|Show|Hide|Open)\b/g;

const browser = await launchBrowser();
async function contextFor(who) {
  const ctx = await browser.newContext({ viewport: WIDTHS[2] });
  if (who === "anon") return ctx;
  const c = who === "sa" ? SA : creds[who];
  const p = await ctx.newPage();
  await p.goto(BASE + "/login");
  await p.fill("#email", c.email);
  await p.fill("#password", c.password);
  await p.click("button[type=submit]");
  await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 }).catch(() => {});
  await p.close();
  return ctx;
}
const saCtx = await contextFor("sa");
const accounts = await saCtx.newPage();
await accounts.goto(BASE + "/pengaturan/akun");
await accounts.waitForLoadState("networkidle");
async function setAccounts(button) {
  for (const k of ["kasir", "kost"]) {
    const b = accounts.locator("article", { hasText: creds[k].email }).getByRole("button", { name: button, exact: true });
    if (await b.count()) {
      await b.click();
      await accounts.locator("dialog[open] button[type=submit]").click();
      await dialogGone(accounts);
    }
  }
}
await setAccounts("Aktifkan");

for (const [who, pages] of Object.entries(PAGES)) {
  const ctx = who === "sa" ? saCtx : await contextFor(who);
  for (const vp of WIDTHS) {
    const p = await ctx.newPage();
    await p.setViewportSize(vp);
    const problems = { overflow: [], small: [], english: [] };
    for (const url of pages) {
      await p.goto(BASE + url);
      await p.waitForLoadState("networkidle").catch(() => {});
      const r = await p.evaluate(() => {
        const W = document.documentElement.clientWidth;
        const small = [...document.querySelectorAll("button, a[href], input:not([type=hidden]), select, summary, [role=radio], [role=tab]")]
          .filter((e) => {
            const b = e.getBoundingClientRect();
            if (!b.width || !b.height || getComputedStyle(e).visibility === "hidden") return false;
            if (e.tagName === "A" && !e.className && e.closest("p, li")) return false; // inline text link
            const t = e.tagName === "INPUT" && ["checkbox", "radio"].includes(e.type) ? (e.closest("label")?.getBoundingClientRect() ?? b) : b;
            return t.height < 43.5;
          })
          .map((e) => `"${(e.getAttribute("aria-label") || e.textContent || e.getAttribute("name") || e.tagName).trim().slice(0, 24)}" ${Math.round(e.getBoundingClientRect().height)}px`);
        return { overflow: document.documentElement.scrollWidth - W, small: [...new Set(small)], text: document.body.innerText };
      });
      if (r.overflow > 1) problems.overflow.push(`${url} (+${r.overflow}px)`);
      if (r.small.length) problems.small.push(`${url}: ${r.small.slice(0, 3).join(", ")}`);
      const en = [...new Set(r.text.match(ENGLISH) ?? [])];
      if (en.length) problems.english.push(`${url}: ${en.join(",")}`);
      if (vp.width === 390) await p.screenshot({ path: out(`tampilan/${who}${url.replace(/[/[\].]/g, "_")}-390.png`), fullPage: true });
    }
    check(`tampilan ${who} ${vp.width}px: tanpa geser horizontal (${pages.length} halaman)`, problems.overflow.length === 0, problems.overflow.join("; "));
    check(`tampilan ${who} ${vp.width}px: target sentuh minimal 44px`, problems.small.length === 0, problems.small.join("; "));
    check(`tampilan ${who} ${vp.width}px: tanpa kata Inggris di UI`, problems.english.length === 0, problems.english.join("; "));
    await p.close();
  }
}

await setAccounts("Nonaktifkan");
for (const k of ["kasir", "kost"]) {
  check(`akun uji ${k} dinonaktifkan lagi`, (await accounts.locator("article", { hasText: creds[k].email }).textContent()).includes("Aktifkan"));
}
await browser.close();

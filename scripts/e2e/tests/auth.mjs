import { BASE, SA, creds, check, launchBrowser, host, waitText } from "../lib.mjs";
const path = (p) => new URL(p.url()).pathname + new URL(p.url()).search;

const browser = await launchBrowser();

async function login(ctx, { email, password }, next) {
  const page = await ctx.newPage();
  await page.goto(BASE + (next ? `/login?next=${encodeURIComponent(next)}` : "/login"));
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click('button[type=submit]');
  await page.waitForLoadState("networkidle");
  return page;
}
async function navLabels(page) {
  return page.$$eval('nav[aria-label="Menu utama"]:not(.fixed) a .sr-only', (els) => els.map((e) => e.textContent));
}
async function gotoPath(page, p) {
  await page.goto(BASE + p);
  await page.waitForLoadState("networkidle");
  return path(page);
}

// ---------- Super Admin ----------
const saCtx = await browser.newContext();
{
  const p = await login(saCtx, { email: SA.email, password: "salah-sekali" });
  check("login password salah ditolak", (await p.textContent("[role=alert]"))?.includes("Email atau password salah"));
  await p.close();
}
let sa = await login(saCtx, SA);
check("super admin → /dashboard", path(sa) === "/dashboard", path(sa));
check("menu super admin", JSON.stringify(await navLabels(sa)) === JSON.stringify(["Dashboard", "Barber", "Kost", "Laporan", "Pengaturan"]), JSON.stringify(await navLabels(sa)));
check("super admin buka /barber/kasir", (await gotoPath(sa, "/barber/kasir")) === "/barber/kasir");
check("super admin buka /kost", (await gotoPath(sa, "/kost")) === "/kost");
check("super admin buka /login → dashboard", (await gotoPath(sa, "/login")) === "/dashboard");
check("super admin buka / → dashboard", (await gotoPath(sa, "/")) === "/dashboard");
await gotoPath(sa, "/pengaturan/akun");
check("halaman akun tampil", (await sa.textContent("h1"))?.trim() === "Akun");

async function cardFor(page, email) {
  return page.locator("article", { hasText: email });
}
async function submitDialog(page) {
  await page.locator("dialog[open] button[type=submit]").click();
  // Wait until the pending label ("…") is gone, i.e. the server action finished.
  await page.waitForFunction(() => { const b = document.querySelector("dialog[open] button[type=submit]"); return !b || !b.textContent.includes("…"); }, null, { timeout: 15000 });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
}

// self-protection
{
  const me = await cardFor(sa, SA.email);
  check("akun sendiri: tombol ubah role nonaktif", await me.getByRole("button", { name: "Ubah role" }).isDisabled());
  check("akun sendiri: tombol nonaktifkan nonaktif", await me.getByRole("button", { name: /Nonaktifkan/ }).isDisabled());
}

// create accounts (or reactivate if a previous run created them)
for (const [key, role] of [["kasir", "kasir_barber"], ["kost", "admin_kost"]]) {
  const c = creds[key];
  if ((await (await cardFor(sa, c.email)).count()) > 0) {
    console.log(`info  ${c.email} sudah ada (run sebelumnya)`);
    continue;
  }
  await sa.getByRole("button", { name: "Tambah Akun" }).click();
  await sa.fill("#fullName", c.name);
  await sa.fill("#new-email", c.email);
  await sa.selectOption("#new-role", role);
  if (key === "kasir") {
    await sa.fill("#new-password", "1234567");
    await sa.locator("dialog[open] button[type=submit]").click();
    check("validasi client: password < 8 ditolak", (await sa.textContent("#new-password-error"))?.includes("minimal 8"));
  }
  await sa.fill("#new-password", c.password);
  await submitDialog(sa);
  check(`buat akun ${role}`, (await (await cardFor(sa, c.email)).count()) === 1);
}

// duplicate email (server)
{
  await sa.getByRole("button", { name: "Tambah Akun" }).click();
  await sa.fill("#fullName", "Duplikat");
  await sa.fill("#new-email", creds.kasir.email);
  await sa.fill("#new-password", "password123");
  await submitDialog(sa);
  check("email duplikat ditolak (server)", (await sa.textContent("dialog[open]"))?.includes("Email sudah terdaftar"));
  await sa.keyboard.press("Escape");
}

// ensure both active (rerun safety)
for (const key of ["kasir", "kost"]) {
  const card = await cardFor(sa, creds[key].email);
  if ((await card.textContent()).includes("Nonaktif") && (await card.getByRole("button", { name: "Aktifkan" }).count())) {
    await card.getByRole("button", { name: "Aktifkan" }).click();
    await submitDialog(sa);
  }
}

// role change round trip
{
  let card = await cardFor(sa, creds.kasir.email);
  await card.getByRole("button", { name: "Ubah role" }).click();
  await sa.selectOption("#edit-role", "admin_kost");
  await submitDialog(sa);
  card = await cardFor(sa, creds.kasir.email);
  check("ubah role kasir → admin kost", (await card.textContent()).includes("Admin Kost"));
  await card.getByRole("button", { name: "Ubah role" }).click();
  await sa.selectOption("#edit-role", "kasir_barber");
  await submitDialog(sa);
  check("ubah role kembali → kasir barber", (await (await cardFor(sa, creds.kasir.email)).textContent()).includes("Kasir Barber"));
}

// reset password: capture the real request, then replay it with a short password (server validation)
{
  const card = await cardFor(sa, creds.kasir.email);
  await card.getByRole("button", { name: "Ganti password" }).click();
  await sa.fill("#reset-password", creds.kasir.password);
  const [req] = await Promise.all([
    sa.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]),
    sa.locator("dialog[open] button[type=submit]").click(),
  ]);
  // Wait for this action's own message, not the notice left by the previous step.
  await waitText(sa, "[role=status]", "Password berhasil diubah");
  const shown = async (sel) => (await sa.locator(sel).allTextContents()).join(" | ");
  check("reset password (sama, valid) berhasil", (await shown("[role=status]")).includes("Password berhasil diubah"), `status="${await shown("[role=status]")}" alert="${await shown("[role=alert]")}" dialog=${await sa.locator("dialog[open]").count()}`);

  const headers = { ...req.headers() };
  delete headers["content-length"];
  const body = req.postData().replace(creds.kasir.password, "1234567");
  const res = await sa.request.post(req.url(), { headers, data: body });
  const text = await res.text();
  check("validasi server: password < 8 ditolak", text.includes("Password minimal 8 karakter"), `status ${res.status()}`);
}

// ---------- Kasir ----------
const kasirCtx = await browser.newContext();
let ks = await login(kasirCtx, creds.kasir);
check("kasir → /barber/kasir", path(ks) === "/barber/kasir", path(ks));
check("menu kasir: Dashboard dan Barber", JSON.stringify(await navLabels(ks)) === JSON.stringify(["Dashboard", "Barber"]), JSON.stringify(await navLabels(ks)));
check("kasir buka /dashboard (dashboard kasir)", (await gotoPath(ks, "/dashboard")) === "/dashboard", path(ks));
for (const p of ["/kost", "/pengaturan/akun", "/keuangan", "/laporan"]) {
  check(`kasir buka ${p} ditolak`, (await gotoPath(ks, p)) === "/barber/kasir", path(ks));
}

// ---------- Admin kost ----------
const kostCtx = await browser.newContext();
let kt = await login(kostCtx, creds.kost);
check("admin kost → /kost", path(kt) === "/kost", path(kt));
check("menu admin kost: Dashboard dan Kost", JSON.stringify(await navLabels(kt)) === JSON.stringify(["Dashboard", "Kost"]), JSON.stringify(await navLabels(kt)));
check("admin kost buka /dashboard (dashboard kost)", (await gotoPath(kt, "/dashboard")) === "/dashboard", path(kt));
for (const p of ["/barber/kasir", "/pengaturan/akun", "/laporan"]) {
  check(`admin kost buka ${p} ditolak`, (await gotoPath(kt, p)) === "/kost", path(kt));
}

// next param + open-redirect guard
{
  const ctx = await browser.newContext();
  const p = await login(ctx, SA, "/pengaturan/akun");
  check("login dengan next → /pengaturan/akun", path(p) === "/pengaturan/akun", path(p));
  await ctx.close();
  const ctx2 = await browser.newContext();
  const p2 = await login(ctx2, SA, "//evil.example.com");
  check("next //evil diabaikan → /dashboard", new URL(p2.url()).host === host && path(p2) === "/dashboard", p2.url());
  await ctx2.close();
  const ctx3 = await browser.newContext();
  const p3 = await login(ctx3, creds.kost, "/barber/kasir");
  check("next ke menu role lain diabaikan (admin kost)", path(p3) === "/kost", path(p3));
  await ctx3.close();
}

// ---------- Deactivate (final state: both inactive) ----------
await gotoPath(sa, "/pengaturan/akun");
for (const key of ["kasir", "kost"]) {
  const card = await cardFor(sa, creds[key].email);
  await card.getByRole("button", { name: "Nonaktifkan" }).click();
  await submitDialog(sa);
  check(`nonaktifkan ${key}`, (await (await cardFor(sa, creds[key].email)).textContent()).includes("Nonaktif"));
}
check("sesi kasir yang terbuka ditendang ke login", (await gotoPath(ks, "/barber/kasir")).startsWith("/login?error=nonaktif"), path(ks));
check("pesan nonaktif tampil", (await ks.textContent("[role=alert]"))?.includes("dinonaktifkan"));
{
  const ctx = await browser.newContext();
  const p = await login(ctx, creds.kasir);
  check("login kasir nonaktif ditolak", path(p).startsWith("/login") && (await p.textContent("[role=alert]"))?.includes("dinonaktifkan"), path(p));
  await ctx.close();
}

// logout
{
  await sa.getByRole("button", { name: /Menu pengguna/ }).click();
  await sa.getByRole("menuitem", { name: "Keluar" }).click();
  await sa.waitForURL((u) => u.pathname === "/login", { timeout: 15000 }).catch(() => {});
  check("logout → /login", path(sa) === "/login", path(sa));
  check("setelah logout /dashboard ditolak", (await gotoPath(sa, "/dashboard")).startsWith("/login"), path(sa));
}

await browser.close();

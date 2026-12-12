// Shared helpers for the E2E and RLS tests. Every value comes from environment variables (.env.test);
// nothing secret lives in this folder. See README.md.
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function need(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Environment variable ${name} belum diisi (lihat scripts/e2e/README.md).`);
  return v;
}

export const BASE = process.env.E2E_BASE_URL || "http://localhost:3125";
export const url = need("NEXT_PUBLIC_SUPABASE_URL");
export const key = need("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
export const SA = { email: need("E2E_SA_EMAIL"), password: need("E2E_SA_PASSWORD") };
export const creds = {
  kasir: { name: process.env.E2E_KASIR_NAME || "Uji Kasir", email: need("E2E_KASIR_EMAIL"), password: need("E2E_KASIR_PASSWORD") },
  kost: { name: process.env.E2E_KOST_NAME || "Uji Admin Kost", email: need("E2E_KOST_EMAIL"), password: need("E2E_KOST_PASSWORD") },
};

const here = path.dirname(fileURLToPath(import.meta.url));
/** Output folder for screenshots and downloads (git-ignored). */
export function out(name) {
  const dir = path.join(here, ".out");
  fs.mkdirSync(path.join(dir, path.dirname(name)), { recursive: true });
  return path.join(dir, name);
}

// ---------- results ----------
let pass = 0;
let fail = 0;
export function check(name, ok, extra = "") {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && extra ? "  — " + extra : ""}`);
}
// Summary line read by the runner; a failed check makes the process exit with code 1.
process.on("exit", (code) => {
  if (pass + fail) console.log(`\n${pass} lulus, ${fail} gagal`);
  if (fail && code === 0) process.exitCode = 1;
});

// ---------- clients ----------
/** Client logged in as an app user (publishable key + password): RLS applies. */
export async function db(c) {
  const s = createClient(url, key, { auth: { persistSession: false } });
  const { error, data } = await s.auth.signInWithPassword({ email: c.email, password: c.password });
  if (error) throw new Error(`${c.email}: ${error.message}`);
  s.uid = data.user.id;
  return s;
}
export const anon = () => createClient(url, key, { auth: { persistSession: false } });

/**
 * Service-role client, for CLEANUP and the final safety reset only (never to test behaviour).
 * Test data must be removable even where the app forbids deletes (e.g. guard_correction).
 */
export function admin() {
  return createClient(url, need("SUPABASE_SECRET_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
}

// ---------- browser ----------
export async function launchBrowser() {
  return chromium.launch({
    channel: process.env.E2E_BROWSER_CHANNEL || "msedge",
    headless: process.env.E2E_HEADLESS !== "false",
  });
}
export const pathOf = (p) => new URL(p.url()).pathname;

// Waits for a condition instead of a fixed pause. On timeout they return quietly: the check that
// follows reports the failure with its own message.
/** Waits until no <dialog open> is left (the server action finished and closed it). */
export async function dialogGone(p, timeout = 10000) {
  await p.waitForFunction(() => !document.querySelector("dialog[open]"), null, { timeout }).catch(() => {});
  await p.waitForLoadState("networkidle").catch(() => {});
}
/** Waits until any element matching `selector` contains `text`. */
export async function waitText(p, selector, text, timeout = 10000) {
  await p
    .waitForFunction(([sel, t]) => [...document.querySelectorAll(sel)].some((e) => e.textContent.includes(t)), [selector, text], { timeout })
    .catch(() => {});
}
export const host = new URL(BASE).host;

// ---------- dates (Asia/Jakarta) ----------
export const jkt = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);

// ---------- snapshot of real data ----------
const SNAP_TABLES = [
  "profiles", "barbers", "barber_category_commissions", "barber_transactions", "transaction_items", "bookings",
  "expenses", "stock_items", "stock_movements", "media_files", "rooms", "room_types", "facilities", "room_facilities",
  "tenants", "rent_invoices", "rent_payments", "payment_methods", "expense_categories", "services", "service_categories",
  "corrections", "midtrans_payments", "customers", "customer_reminders", "message_templates",
];
/** Row counts plus key rows. Activity-log rows are excluded on purpose (the log is append-only). */
export async function snapshot(client) {
  const snap = {};
  for (const t of SNAP_TABLES) {
    const { count, error } = await client.from(t).select("*", { count: "exact", head: true });
    if (error) throw new Error(`snapshot ${t}: ${error.message}`);
    snap[t] = count;
  }
  const rows = async (t, cols, order = "id") => (await client.from(t).select(cols).order(order)).data;
  snap.app_settings = await rows("app_settings", "key, value", "key");
  snap.profiles_rows = await rows("profiles", "id, full_name, role, is_active");
  snap.barbers_rows = await rows("barbers", "id, name, commission_type, commission_value, is_active, photo_path");
  snap.services_rows = await rows("services", "id, name, price, is_active, is_flexible_price, is_addon");
  snap.payment_methods_rows = await rows("payment_methods", "id, name, is_active, requires_proof");
  snap.rooms_rows = await rows("rooms", "id, room_number, price, status, is_active");
  snap.expense_categories_rows = await rows("expense_categories", "id, name, is_active");
  snap.message_templates_rows = await rows("message_templates", "id, name, kind, body, is_active");
  return snap;
}
export function diffSnapshots(a, b) {
  return Object.keys({ ...a, ...b }).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
}

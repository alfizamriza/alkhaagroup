// Runs every E2E/RLS test in order. For each test:
//   cleanup -> snapshot before -> test -> cleanup -> snapshot after (must be identical).
// Usage: npm run test:e2e            (all tests)
//        npm run test:e2e -- kasir   (only the named tests)
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BASE, admin, snapshot, diffSnapshots } from "./lib.mjs";
import { cleanup } from "./cleanup.mjs";
import { STUB_SERVER_KEY, STUB_SIGNATURE_KEY, STUB_URL } from "./midtrans-stub.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");

// Order matters: auth creates the test accounts on a fresh project.
const TESTS = ["auth", "master", "master-b", "kasir", "barber-b", "kost-a", "kost-b", "laporan", "koreksi", "booking", "midtrans", "tampilan", "perlu-ditindak", "pelanggan-db", "pelanggan", "dashboard-pelanggan"];
const only = process.argv.slice(2);
const unknown = only.filter((t) => !TESTS.includes(t));
if (unknown.length) {
  console.error(`Uji tidak dikenal: ${unknown.join(", ")}. Pilihan: ${TESTS.join(", ")}`);
  process.exit(2);
}
const selected = only.length ? TESTS.filter((t) => only.includes(t)) : TESTS;

// ---------- app server ----------
async function reachable() {
  try {
    const r = await fetch(`${BASE}/login`, { redirect: "manual" });
    return r.status < 500;
  } catch {
    return false;
  }
}
let server = null;
if (!(await reachable())) {
  const u = new URL(BASE);
  if (process.env.E2E_START_SERVER === "false" || !["localhost", "127.0.0.1"].includes(u.hostname)) {
    console.error(`Aplikasi tidak bisa dibuka di ${BASE}. Jalankan aplikasinya dulu atau periksa E2E_BASE_URL.`);
    process.exit(2);
  }
  console.log(`Menjalankan "next start" di port ${u.port || 80} (perlu "npm run build" lebih dulu)…`);
  // Cloudflare Turnstile test keys (always pass) unless E2E_TURNSTILE=real. Process env wins over
  // .env.local, and the page reads TURNSTILE_SITE_KEY at request time, so no rebuild is needed.
  const turnstile =
    process.env.E2E_TURNSTILE === "real"
      ? {}
      : { TURNSTILE_SITE_KEY: "1x00000000000000000000AA", TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA" };
  // Midtrans: always the local stub (scripts/e2e/midtrans-stub.mjs) with fake keys, never the real
  // sandbox. The app honours MIDTRANS_API_BASE_URL only when MIDTRANS_IS_PRODUCTION is not "true".
  const midtrans = {
    MIDTRANS_SERVER_KEY: STUB_SERVER_KEY,
    MIDTRANS_SIGNATURE_SECRET_KEY: STUB_SIGNATURE_KEY,
    MIDTRANS_SIGNATURE_SECRET_KEY_OLD: "",
    MIDTRANS_IS_PRODUCTION: "false",
    MIDTRANS_API_BASE_URL: STUB_URL,
  };
  server = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-p", u.port || "80"], {
    cwd: root,
    env: { ...process.env, ...turnstile, ...midtrans },
    stdio: ["ignore", "ignore", "inherit"],
  });
  const until = Date.now() + 60_000;
  while (!(await reachable())) {
    if (Date.now() > until || server.exitCode !== null) {
      console.error("Server tidak berhasil dijalankan. Sudah menjalankan npm run build?");
      server.kill();
      process.exit(2);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}
const stopServer = () => server?.kill();
process.on("exit", stopServer);

// ---------- run ----------
function runTest(name) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(here, "tests", `${name}.mjs`)], { cwd: root, stdio: ["ignore", "pipe", "inherit"] });
    let tail = "";
    child.stdout.on("data", (d) => {
      process.stdout.write(d);
      tail = (tail + d).slice(-400);
    });
    child.on("close", (code) => {
      const m = tail.match(/(\d+) lulus, (\d+) gagal/);
      resolve({ code, pass: m ? +m[1] : 0, fail: m ? +m[2] : 0 });
    });
  });
}

const s = admin();
const results = [];
await cleanup(); // leftovers from an interrupted earlier run
for (const name of selected) {
  console.log(`\n========== ${name} ==========`);
  const before = await snapshot(s);
  const r = await runTest(name);
  try {
    await cleanup({ settings: before.app_settings });
  } catch (e) {
    // Data state unknown: stop here so the next test does not run on leftovers.
    console.error(`\nPEMBERSIHAN GAGAL setelah ${name}: ${e.message}`);
    console.error("Perbaiki cleanup.mjs, lalu jalankan: node --env-file=.env.test scripts/e2e/cleanup.mjs");
    stopServer();
    process.exit(1);
  }
  const diff = diffSnapshots(before, await snapshot(s));
  for (const k of diff) console.log(`SNAPSHOT BEDA  ${k}`);
  const ok = r.code === 0 && r.fail === 0 && diff.length === 0;
  results.push({ name, ...r, diff: diff.length, ok });
  console.log(`---------- ${name}: ${ok ? "OK" : "GAGAL"} (${r.pass} lulus, ${r.fail} gagal, kode ${r.code}, snapshot ${diff.length ? "BEDA" : "identik"})`);
}

console.log("\n========== ringkasan ==========");
for (const r of results) console.log(`${r.ok ? "OK   " : "GAGAL"}  ${r.name.padEnd(9)} ${String(r.pass).padStart(4)} lulus  ${r.fail} gagal  snapshot ${r.diff ? "BEDA" : "identik"}`);
const failed = results.filter((r) => !r.ok);
console.log(failed.length ? `\n${failed.length} uji gagal.` : "\nSemua uji lulus; data asli tidak berubah.");
stopServer();
process.exit(failed.length ? 1 : 0);

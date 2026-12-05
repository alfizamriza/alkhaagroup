import "server-only";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/types/database";

type ApplyArgs = Database["public"]["Functions"]["midtrans_apply_status"]["Args"];

// Midtrans Core API (QRIS). Server only: the server key never reaches the client bundle.
// Never log the server key, the Authorization header, or whole payloads.

const SANDBOX_URL = "https://api.sandbox.midtrans.com";
const PRODUCTION_URL = "https://api.midtrans.com";
const TIMEOUT_MS = 10_000;

export class MidtransUnavailableError extends Error {
  constructor() {
    super("Midtrans tidak bisa dihubungi");
    this.name = "MidtransUnavailableError";
  }
}

function serverKey(): string {
  const key = process.env.MIDTRANS_SERVER_KEY;
  if (!key) throw new Error("MIDTRANS_SERVER_KEY belum diisi");
  return key;
}

export function isMidtransConfigured(): boolean {
  return !!process.env.MIDTRANS_SERVER_KEY;
}

function baseUrl(): string {
  const production = process.env.MIDTRANS_IS_PRODUCTION === "true";
  if (production) return PRODUCTION_URL;
  // Test stub (scripts/e2e). Ignored in production so a stray value cannot redirect payments.
  return process.env.MIDTRANS_API_BASE_URL || SANDBOX_URL;
}

type MidtransBody = Record<string, unknown> & { status_code?: string; status_message?: string };

async function call(method: "GET" | "POST", path: string, body?: unknown): Promise<MidtransBody> {
  let res: Response;
  try {
    res = await fetch(`${baseUrl()}${path}`, {
      method,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Basic ${Buffer.from(`${serverKey()}:`).toString("base64")}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new MidtransUnavailableError();
  }
  if (res.status >= 500) throw new MidtransUnavailableError();
  // Wrong or missing key (HTTP 401 {"error":"Unauthorized"}): a setup problem, not a rejected
  // payment. Treated as unavailable so the kasir is pointed to manual QRIS. No key in the log.
  if (res.status === 401) {
    console.error("midtrans: 401 Unauthorized, periksa MIDTRANS_SERVER_KEY dan MIDTRANS_IS_PRODUCTION");
    throw new MidtransUnavailableError();
  }
  try {
    return (await res.json()) as MidtransBody;
  } catch {
    throw new MidtransUnavailableError();
  }
}

/**
 * Fetches the QR image (actions[name=generate-qr-code], image/png) from the URL Midtrans returned,
 * server side. Sandbox check (5 Dec 2026): the URL needs no Authorization, so the server key is not
 * sent with it. Only Midtrans hosts (or the test stub outside production) are allowed, so a stored
 * URL can never make the server fetch anything else.
 */
export async function fetchQrImage(url: string): Promise<{ body: ArrayBuffer; type: string }> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new MidtransUnavailableError();
  }
  const allowed = new Set([new URL(SANDBOX_URL).host, new URL(PRODUCTION_URL).host, new URL(baseUrl()).host]);
  const secure = u.protocol === "https:" || (process.env.MIDTRANS_IS_PRODUCTION !== "true" && u.host === new URL(baseUrl()).host);
  if (!allowed.has(u.host) || !secure) throw new MidtransUnavailableError();
  let res: Response;
  try {
    res = await fetch(u, {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new MidtransUnavailableError();
  }
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || !type.startsWith("image/")) throw new MidtransUnavailableError();
  return { body: await res.arrayBuffer(), type };
}

/** "TRJ-20261204153012-K3X9QA" (Jakarta time + 6 random characters). */
export function newOrderId(now: Date = new Date()): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const rand = Array.from({ length: 6 }, () => chars[randomInt(chars.length)]).join("");
  return `TRJ-${p.year}${p.month}${p.day}${p.hour}${p.minute}${p.second}-${rand}`;
}

/** Midtrans times are "YYYY-MM-DD HH:mm:ss" in WIB (QRIS charge: expiry_time = 15 minutes). */
function parseWib(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) return null;
  return new Date(`${value.replace(" ", "T")}+07:00`).toISOString();
}

export type ChargeResult =
  | { ok: true; transactionId: string | null; qrUrl: string; expiryTime: string | null }
  | { ok: false };

export async function chargeQris(orderId: string, amount: number): Promise<ChargeResult> {
  const data = await call("POST", "/v2/charge", {
    payment_type: "qris",
    transaction_details: { order_id: orderId, gross_amount: amount },
    qris: { acquirer: "gopay" },
  });
  const actions = Array.isArray(data.actions) ? (data.actions as { name?: string; url?: string }[]) : [];
  const qrUrl = actions.find((a) => a.name === "generate-qr-code")?.url;
  if (!["200", "201"].includes(String(data.status_code)) || !qrUrl) return { ok: false };
  return {
    ok: true,
    transactionId: typeof data.transaction_id === "string" ? data.transaction_id : null,
    qrUrl,
    expiryTime: parseWib(data.expiry_time),
  };
}

export type MidtransStatus = {
  order_id: string;
  status_code: string;
  transaction_status?: string;
  fraud_status?: string;
  gross_amount?: string;
  transaction_id?: string;
};

/** GET /v2/{order_id}/status. status_code "404" = Midtrans does not know the order. */
export async function getQrisStatus(orderId: string): Promise<MidtransStatus> {
  const data = await call("GET", `/v2/${encodeURIComponent(orderId)}/status`);
  return {
    order_id: String(data.order_id ?? orderId),
    status_code: String(data.status_code ?? ""),
    transaction_status: typeof data.transaction_status === "string" ? data.transaction_status : undefined,
    fraud_status: typeof data.fraud_status === "string" ? data.fraud_status : undefined,
    gross_amount: typeof data.gross_amount === "string" ? data.gross_amount : undefined,
    transaction_id: typeof data.transaction_id === "string" ? data.transaction_id : undefined,
  };
}

/**
 * Cancel a pending QRIS charge; falls back to expire when cancel is refused.
 * Sandbox answers: cancel ok -> status_code "200"; not cancellable -> "412"; expire ok -> "407".
 */
export async function cancelQris(orderId: string): Promise<void> {
  const id = encodeURIComponent(orderId);
  const res = await call("POST", `/v2/${id}/cancel`);
  if (String(res.status_code) !== "200") await call("POST", `/v2/${id}/expire`);
}

/**
 * Notification signature (Midtrans, since 28 Oct 2026):
 *   sha512(order_id + status_code + gross_amount + Signature Secret Key) == signature_key
 * The Signature Secret Key is a separate dashboard key, no longer the server key. During a
 * rotation MIDTRANS_SIGNATURE_SECRET_KEY_OLD is accepted too (Midtrans retries with the old key).
 * gross_amount is used exactly as sent (e.g. "50000.00"). Constant-time comparison.
 */
export function verifySignature(payload: Record<string, unknown>): boolean {
  const { order_id, status_code, gross_amount, signature_key } = payload;
  if (![order_id, status_code, gross_amount, signature_key].every((v) => typeof v === "string")) return false;
  const secrets = [process.env.MIDTRANS_SIGNATURE_SECRET_KEY, process.env.MIDTRANS_SIGNATURE_SECRET_KEY_OLD].filter(
    (k): k is string => !!k,
  );
  const given = Buffer.from(String(signature_key), "utf8");
  let ok = false;
  for (const secret of secrets) {
    const expected = Buffer.from(createHash("sha512").update(`${order_id}${status_code}${gross_amount}${secret}`).digest("hex"), "utf8");
    if (expected.length === given.length && timingSafeEqual(expected, given)) ok = true;
  }
  return ok;
}

export function isSignatureConfigured(): boolean {
  return !!process.env.MIDTRANS_SIGNATURE_SECRET_KEY;
}

/** Notification fields kept in raw_payload (no signature_key, no customer data). */
export function sanitizeNotification(payload: Record<string, unknown>) {
  const keep = ["order_id", "transaction_status", "fraud_status", "status_code", "gross_amount", "transaction_id", "transaction_time", "payment_type", "acquirer"];
  return Object.fromEntries(keep.filter((k) => typeof payload[k] === "string").map((k) => [k, payload[k]]));
}

export type ApplyResult = { ok: true; status: string } | { ok: false; reason: "unknown_order" | "amount_mismatch" | "error" };

/**
 * Stores a status answered by the Midtrans status API (never a raw notification) through
 * midtrans_apply_status(): idempotent, settlement is final, amount must match.
 * `notification`: the sanitized webhook payload that triggered the check, kept for audit.
 */
export async function applyStatus(s: MidtransStatus, notification?: Record<string, unknown>): Promise<ApplyResult> {
  if (s.status_code === "404" || !s.transaction_status) return { ok: false, reason: "unknown_order" };
  const { data, error } = await createAdminClient().rpc("midtrans_apply_status", {
    p_order_id: s.order_id,
    p_status: s.transaction_status,
    p_fraud_status: s.fraud_status ?? null,
    p_gross_amount: s.gross_amount === undefined ? null : Number(s.gross_amount),
    p_transaction_id: s.transaction_id ?? null,
    // Only the fields we use; no signature, no customer data.
    p_raw: {
      source: "status_api",
      transaction_status: s.transaction_status,
      fraud_status: s.fraud_status ?? null,
      status_code: s.status_code,
      gross_amount: s.gross_amount ?? null,
      transaction_id: s.transaction_id ?? null,
      checked_at: new Date().toISOString(),
      ...(notification ? { notification } : {}),
    },
    // Generated types mark every argument as non-null; the SQL function accepts null for these.
  } as unknown as ApplyArgs);
  if (error) {
    if (error.code === "P0002") return { ok: false, reason: "unknown_order" };
    if (error.code === "22023") return { ok: false, reason: "amount_mismatch" };
    return { ok: false, reason: "error" };
  }
  return { ok: true, status: String(data) };
}

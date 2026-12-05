import {
  applyStatus,
  getQrisStatus,
  isMidtransConfigured,
  isSignatureConfigured,
  MidtransUnavailableError,
  sanitizeNotification,
  verifySignature,
} from "@/lib/midtrans";

// Midtrans HTTP notification (public, no login; /api is a public path in the proxy).
// 1. Signature check (Signature Secret Key). Invalid -> 401 with no detail.
// 2. The payload is NOT trusted: the status is asked again from GET /v2/{order_id}/status.
// 3. midtrans_apply_status() stores it idempotently (settlement final, amount must match).
// Valid notifications always get 200 (also duplicates, unknown orders, amount mismatch), so
// Midtrans does not retry. Only a failed status check (Midtrans or database unreachable) gets 503,
// so Midtrans retries later. Never log the payload, keys or headers: order_id only.

const MAX_BODY = 64 * 1024;
const ORDER_RE = /^TRJ-[0-9]{14}-[A-Z0-9]{6}$/;
const ok = () => new Response("OK", { status: 200 });
const unauthorized = () => new Response(null, { status: 401 });

export async function POST(request: Request) {
  if (!isMidtransConfigured() || !isSignatureConfigured()) return new Response(null, { status: 503 });

  const text = await request.text();
  if (text.length > MAX_BODY) return unauthorized();
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    return unauthorized();
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return unauthorized();
  const body = payload as Record<string, unknown>;
  if (!verifySignature(body)) return unauthorized();

  const orderId = String(body.order_id);
  if (!ORDER_RE.test(orderId)) return ok(); // signed by Midtrans but not one of our orders

  try {
    const status = await getQrisStatus(orderId);
    const result = await applyStatus(status, sanitizeNotification(body));
    if (!result.ok) {
      if (result.reason === "error") {
        console.error("midtrans notification: status not stored", orderId);
        return new Response(null, { status: 503 });
      }
      console.warn(`midtrans notification: ${result.reason}`, orderId);
    }
    return ok();
  } catch (e) {
    if (e instanceof MidtransUnavailableError) {
      console.error("midtrans notification: status check unavailable", orderId);
      return new Response(null, { status: 503 });
    }
    throw e;
  }
}

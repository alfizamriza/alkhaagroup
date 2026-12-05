// Local stand-in for the Midtrans Core API, for E2E tests only. Response shapes follow the real
// sandbox (checked 5 Dec 2026): status_code "201" pending, "200" settlement and cancel, "407" expire,
// "412" not updatable, "404" unknown order (all with HTTP 200); expiry_time in WIB, 15 minutes. The app reaches it through
// MIDTRANS_API_BASE_URL, which the app honours only when MIDTRANS_IS_PRODUCTION is not "true".
// No real Midtrans key is involved: run-all.mjs gives the app a fake server key.
//
//   POST /v2/charge              -> pending QRIS with a QR image URL on this stub
//   GET  /v2/:order/status       -> current state (404 status_code for unknown orders)
//   POST /v2/:order/cancel       -> cancel (only while pending)
//   POST /v2/:order/expire       -> expire (only while pending)
//   GET  /v2/qris/:order/qr-code -> SVG image
// Test controls (not part of Midtrans):
//   POST /__set {order_id, transaction_status, fraud_status?, gross_amount?}
//   GET  /__orders               -> all orders
//   POST /__mode {mode: "ok" | "down" | "reject"}
import http from "node:http";

export const STUB_PORT = 3126;
export const STUB_URL = `http://127.0.0.1:${STUB_PORT}`;
export const STUB_SERVER_KEY = "UJI-stub-server-key";
export const STUB_SIGNATURE_KEY = "UJI-stub-signature-secret";

export function startMidtransStub(port = STUB_PORT) {
  const orders = new Map();
  let mode = "ok";
  const expectedAuth = `Basic ${Buffer.from(`${STUB_SERVER_KEY}:`).toString("base64")}`;

  const send = (res, status, body, type = "application/json") => {
    res.writeHead(status, { "Content-Type": type });
    res.end(type === "application/json" ? JSON.stringify(body) : body);
  };
  const readJson = (req) =>
    new Promise((resolve) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        try {
          resolve(raw ? JSON.parse(raw) : {});
        } catch {
          resolve({});
        }
      });
    });
  const CODES = { pending: "201", settlement: "200", cancel: "200", expire: "407" };
  const wib = (ms) => new Date(ms + 7 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
  const statusBody = (o) => ({
    status_code: CODES[o.transaction_status] ?? "202",
    expiry_time: o.expiry_time,
    order_id: o.order_id,
    transaction_id: o.transaction_id,
    transaction_status: o.transaction_status,
    fraud_status: o.fraud_status,
    gross_amount: o.gross_amount,
    payment_type: "qris",
  });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    const p = url.pathname;

    // ---- test controls ----
    if (p === "/__set" && req.method === "POST") {
      const b = await readJson(req);
      const o = orders.get(b.order_id);
      if (!o) return send(res, 404, { error: "unknown" });
      Object.assign(o, { transaction_status: b.transaction_status ?? o.transaction_status });
      if ("fraud_status" in b) o.fraud_status = b.fraud_status;
      if ("gross_amount" in b) o.gross_amount = b.gross_amount;
      return send(res, 200, statusBody(o));
    }
    if (p === "/__orders") return send(res, 200, [...orders.values()]);
    if (p === "/__mode" && req.method === "POST") {
      mode = (await readJson(req)).mode ?? "ok";
      return send(res, 200, { mode });
    }

    // ---- QR image (no auth needed, like a public image URL) ----
    const qr = p.match(/^\/v2\/qris\/([^/]+)\/qr-code$/);
    if (qr) {
      const cells = Array.from({ length: 21 * 21 }, (_, i) => ((i * 7919) % 3 === 0 ? 1 : 0));
      const rects = cells.map((on, i) => (on ? `<rect x="${i % 21}" y="${Math.floor(i / 21)}" width="1" height="1"/>` : "")).join("");
      return send(res, 200, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 21 21" shape-rendering="crispEdges"><rect width="21" height="21" fill="#fff"/><g fill="#000">${rects}</g></svg>`, "image/svg+xml");
    }

    // ---- Midtrans API ----
    if (mode === "down") return send(res, 503, { status_code: "503", status_message: "Service unavailable" });
    if (req.headers.authorization !== expectedAuth) return send(res, 401, { error: "Unauthorized" });

    if (p === "/v2/charge" && req.method === "POST") {
      const b = await readJson(req);
      if (mode === "reject") return send(res, 200, { status_code: "406", status_message: "Duplicate order ID" });
      const id = b.transaction_details?.order_id;
      const o = {
        order_id: id,
        transaction_id: `stub-${id}`,
        transaction_status: "pending",
        fraud_status: "accept",
        gross_amount: `${Number(b.transaction_details?.gross_amount).toFixed(2)}`,
        acquirer: b.qris?.acquirer,
        expiry_time: wib(Date.now() + 15 * 60_000),
      };
      orders.set(id, o);
      return send(res, 200, {
        status_code: "201",
        status_message: "QRIS transaction is created",
        transaction_id: o.transaction_id,
        order_id: id,
        gross_amount: o.gross_amount,
        payment_type: "qris",
        transaction_status: "pending",
        fraud_status: "accept",
        acquirer: o.acquirer,
        expiry_time: o.expiry_time,
        actions: [{ name: "generate-qr-code", method: "GET", url: `http://127.0.0.1:${port}/v2/qris/${encodeURIComponent(o.transaction_id)}/qr-code` }],
      });
    }
    const m = p.match(/^\/v2\/([^/]+)\/(status|cancel|expire)$/);
    if (m) {
      const o = orders.get(decodeURIComponent(m[1]));
      if (!o) return send(res, 200, { status_code: "404", status_message: "Transaction doesn't exist." });
      if (m[2] === "status") return send(res, 200, statusBody(o));
      if (o.transaction_status !== "pending") return send(res, 200, { status_code: "412", status_message: "Transaction status cannot be updated." });
      o.transaction_status = m[2] === "cancel" ? "cancel" : "expire";
      return send(res, 200, statusBody(o));
    }
    return send(res, 404, { error: "not found" });
  });

  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ server, orders, close: () => new Promise((r) => server.close(r)) })));
}

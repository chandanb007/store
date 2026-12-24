/*
 * A stand-in for Razorpay's API that behaves as its documentation says.
 * Start it before startStore():
 *
 *   const razorpay = await startRazorpay();
 *   const store = await startStore({ settings: razorpay.settings() });
 *   razorpay.pay(gatewayOrderId)     a customer pays; returns { id, signature }
 *   razorpay.mode = "down"           stops answering ("ok" to answer again)
 *   razorpay.refunds = "refuse"      refuses refunds ("processed", "pending", "lost")
 */
const http = require("node:http");
const crypto = require("node:crypto");
const { after } = require("node:test");
require("./env");

const KEY_ID = "rzp_test_UnitTests1";
const KEY_SECRET = "stand-in-secret";
const WEBHOOK_SECRET = "stand-in-webhook-secret";
const sign = (secret, text) => crypto.createHmac("sha256", secret).update(text).digest("hex");

// Registered while the test file loads, so it runs at the very end.
let running = null;
after(() => {
  running?.closeAllConnections();
  return running && new Promise((resolve) => { running.close(resolve); });
});

const startRazorpay = async () => {
  let count = 0;
  const id = (prefix) => { count += 1; return `${prefix}_test${String(count).padStart(8, "0")}`; };
  const orders = new Map();
  const payments = new Map();
  const refundsMade = new Map();
  const byKey = new Map(); // refunds by idempotency key
  const calls = [];
  const state = { mode: "ok", refunds: "processed" };

  const answer = (method, url, body, headers) => {
    if (state.mode === "down") return [503, null];
    if (headers.authorization !== `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString("base64")}`) return [401, { error: { description: "Authentication failed" } }];
    if (method === "GET" && url.startsWith("/orders?")) return [200, { items: [] }];
    if (method === "POST" && url === "/orders") {
      if (!Number.isInteger(body.amount) || body.amount < 100 || body.receipt?.length > 40) return [400, { error: { description: "Invalid order" } }];
      const order = { id: id("order"), amount: body.amount, currency: body.currency, receipt: body.receipt };
      orders.set(order.id, order);
      return [200, order];
    }
    let match = /^\/orders\/(\w+)\/payments$/.exec(url);
    if (match) return orders.has(match[1]) ? [200, { items: [...payments.values()].filter((p) => p.order_id === match[1]) }] : [400, { error: { description: "The id provided does not exist" } }];
    match = /^\/payments\/(\w+)\/refund$/.exec(url);
    if (match) {
      if (state.refunds === "refuse") return [400, { error: { description: "Your account does not have enough balance." } }];
      const key = headers["x-refund-idempotency"];
      if (!byKey.has(key)) {
        const refund = { id: id("rfnd"), payment_id: match[1], amount: body.amount, status: state.refunds === "pending" ? "pending" : "processed" };
        refundsMade.set(refund.id, refund);
        byKey.set(key, refund);
      }
      return state.refunds === "lost" ? [500, null] : [200, byKey.get(key)]; // lost: done, but the answer doesn't arrive
    }
    match = /^\/refunds\/(\w+)$/.exec(url);
    if (match && refundsMade.has(match[1])) return [200, refundsMade.get(match[1])];
    return [404, { error: { description: "Not found" } }];
  };

  const server = http.createServer(async (req, res) => {
    let text = "";
    for await (const chunk of req) text += chunk;
    const body = text ? JSON.parse(text) : null;
    calls.push({ method: req.method, url: req.url, body });
    const [status, reply] = answer(req.method, req.url, body, req.headers);
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(reply ? JSON.stringify(reply) : "");
  });
  await new Promise((resolve) => { server.listen(0, "127.0.0.1", resolve); });
  process.env.RAZORPAY_API_URL = `http://127.0.0.1:${server.address().port}`;
  running = server;

  return Object.assign(state, {
    KEY_ID, KEY_SECRET, WEBHOOK_SECRET, calls, refundsMade,
    /** Saved settings with working keys, for startStore(). */
    settings: (values = {}) => {
      const { store: { encrypt } } = require("../../src/services/notifications/notificationSettings");
      return { "payments.json": { cod: true, online: true, keyId: KEY_ID, keySecret: encrypt(KEY_SECRET), webhookSecret: encrypt(WEBHOOK_SECRET), ...values } };
    },
    pay: (orderId, values = {}) => {
      const order = orders.get(orderId);
      const payment = { id: id("pay"), order_id: orderId, amount: order.amount, currency: "INR", status: "captured", method: "upi", ...values };
      payments.set(payment.id, payment);
      return { ...payment, signature: sign(KEY_SECRET, `${orderId}|${payment.id}`) };
    },
    /** A webhook message, ready for api.post(url, message). */
    message: (event, payload, secret = WEBHOOK_SECRET) => {
      const raw = JSON.stringify({ event, payload });
      return { raw, headers: { "Content-Type": "application/json", "X-Razorpay-Signature": sign(secret, raw) } };
    },
  });
};

module.exports = { startRazorpay };

const crypto = require("crypto");
const AppError = require("../../utils/appError.js");

/*
 * Talks to Razorpay (https://razorpay.com/docs/api). Amounts are in paise.
 * `keys` is { keyId, keySecret }.
 */
const BASE = (process.env.RAZORPAY_API_URL || "https://api.razorpay.com/v1").replace(/\/+$/, "");
const TIMEOUT = 12000;

/** An error the user should read: the problem is at Razorpay, not in the store. */
const unavailable = (message) => Object.assign(new AppError(message, 502), { expose: true });

/** `refused` is true when Razorpay said no, false when we can't know if it went through. */
class RazorpayError extends AppError {
  constructor(message, { refused, status }) {
    super(message, 502);
    this.expose = true;
    this.refused = refused;
    this.status = status;
  }
}

const call = async (keys, method, path, body, headers = {}) => {
  let response;
  let data;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${keys.keyId}:${keys.keySecret}`).toString("base64")}`,
        ...(body && { "Content-Type": "application/json" }), ...headers,
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    data = await response.json().catch(() => null);
  } catch {
    throw new RazorpayError("Razorpay couldn't be reached. Please try again in a moment.", { refused: false });
  }
  if (response.ok && data) return data;
  const { status } = response;
  const refused = status >= 400 && status < 500 && ![408, 409, 429].includes(status);
  if (status === 401) throw new RazorpayError("Razorpay didn't accept the key ID and secret.", { refused, status });
  throw new RazorpayError(refused ? `Razorpay said: ${data?.error?.description || "the request wasn't accepted."}` : "Razorpay isn't answering properly right now. Please try again in a moment.", { refused, status });
};
const id = encodeURIComponent;

const createOrder = (keys, { amount, receipt, orderNumber }) =>
  call(keys, "POST", "/orders", {
    amount, currency: "INR", receipt, notes: { order: orderNumber },
    // Take the money as soon as the bank agrees; give back what arrives too late.
    payment: { capture: "automatic", capture_options: { automatic_expiry_period: 60, manual_expiry_period: 60, refund_speed: "normal" } },
  });
const paymentsOf = async (keys, gatewayOrderId) => (await call(keys, "GET", `/orders/${id(gatewayOrderId)}/payments`)).items ?? [];
const createRefund = (keys, { paymentId, amount, idempotencyKey, orderNumber }) =>
  call(keys, "POST", `/payments/${id(paymentId)}/refund`, { amount, speed: "normal", notes: { order: orderNumber } }, { "X-Refund-Idempotency": idempotencyKey });
const getRefund = (keys, refundId) => call(keys, "GET", `/refunds/${id(refundId)}`);
/** Fails unless the keys work. */
const checkKeys = (keys) => call(keys, "GET", "/orders?count=1");

const signedWith = (secret, content, signature) => {
  const expected = crypto.createHmac("sha256", secret).update(content).digest();
  const given = Buffer.from(/^[0-9a-f]{64}$/i.test(signature ?? "") ? signature : "", "hex");
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
};

module.exports = { createOrder, paymentsOf, createRefund, getRefund, checkKeys, signedWith, unavailable };

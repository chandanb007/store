const crypto = require("crypto");

// Order numbers run in sequence, so a link with only the number would let
// anyone look up other shoppers' orders. The link also carries a code made
// from the number and a secret, which can't be guessed.
// Set TRACKING_SECRET to keep printed QR codes working if JWT_SECRET changes.
const trackingCode = (orderNumber) =>
  crypto
    .createHmac("sha256", process.env.TRACKING_SECRET || process.env.JWT_SECRET)
    .update(`order-tracking:${orderNumber}`)
    .digest()
    .subarray(0, 12)
    .toString("base64url");

const isTrackingCode = (orderNumber, code) => {
  const expected = Buffer.from(trackingCode(orderNumber));
  const given = Buffer.from(String(code ?? ""));
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
};

// The store's public address: STORE_URL, else the first allowed client origin.
const storeUrl = () =>
  (process.env.STORE_URL || (process.env.CLIENT_ORIGIN || "http://localhost:3000").split(",")[0])
    .trim()
    .replace(/\/+$/, "");

const trackingUrl = (orderNumber) =>
  `${storeUrl()}/tracking/${encodeURIComponent(orderNumber)}?t=${trackingCode(orderNumber)}`;

module.exports = { trackingCode, isTrackingCode, trackingUrl };

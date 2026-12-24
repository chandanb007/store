const fs = require("fs");
const path = require("path");
const Joi = require("joi");
const AppError = require("../../utils/appError.js");
const { store: { encrypt, decrypt } } = require("../notifications/notificationSettings.js");
const razorpay = require("./razorpay.js");

/*
 * Which ways to pay the checkout offers, and the Razorpay keys. Kept in
 * server/data/payments.json (not in Git). Secrets are stored encrypted and
 * never sent back to the browser.
 */
const FILE = process.env.PAYMENT_SETTINGS_FILE || path.join(__dirname, "../../../data/payments.json");
const DEFAULTS = { cod: true, online: false, keyId: "", keySecret: "", webhookSecret: "" };
let cache;
const read = () => {
  if (cache) return cache;
  try {
    cache = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(FILE, "utf8")) };
  } catch (error) {
    if (error.code !== "ENOENT") throw new AppError("The saved payment settings couldn't be read.", 500);
    cache = { ...DEFAULTS };
  }
  return cache;
};

const isTestKey = (keyId) => keyId.startsWith("rzp_test_");
/** The keys in use: { keyId, keySecret, isTest }, or null when there are none. */
const getKeys = () => {
  const { keyId, keySecret } = read();
  const secret = keySecret && decrypt(keySecret);
  return keyId && secret ? { keyId, keySecret: secret, isTest: isTestKey(keyId) } : null;
};
const getWebhookSecret = () => (read().webhookSecret && decrypt(read().webhookSecret)) || null;

/** What the checkout offers now. */
const paymentMethods = () => {
  const { cod, online } = read();
  const methods = [...(cod ? ["COD"] : []), ...(online && getKeys() ? ["RAZORPAY"] : [])];
  return methods.length ? methods : ["COD"];
};

const overview = () => {
  const { cod, online, keyId, keySecret, webhookSecret } = read();
  const unreadable = Boolean(keySecret) && !getKeys();
  return {
    cod, online: online && !unreadable, keyId, hasSecret: Boolean(keySecret) && !unreadable, unreadable, hasWebhookSecret: Boolean(getWebhookSecret()),
    mode: keyId ? (isTestKey(keyId) ? "test" : "live") : null,
    webhookUrl: process.env.API_PUBLIC_URL ? `${process.env.API_PUBLIC_URL.replace(/\/+$/, "")}/api/payments/webhook` : null,
  };
};

const schema = Joi.object({
  cod: Joi.boolean().strict().required(),
  online: Joi.boolean().strict().required(),
  keyId: Joi.string().trim().allow("").max(60).pattern(/^rzp_(test|live)_[A-Za-z0-9]+$/).default("")
    .messages({ "string.pattern.base": "The key ID starts with rzp_test_ or rzp_live_." }),
  // Left empty: keep the saved one.
  keySecret: Joi.string().trim().allow("", null).max(200),
  webhookSecret: Joi.string().trim().allow("", null).max(200),
});

const save = async (input) => {
  const { value, error } = schema.validate(input ?? {}, { stripUnknown: true });
  if (error) throw new AppError(error.details[0].message.replace(/"/g, ""), 400);
  if (!value.cod && !value.online) throw new AppError("Leave at least one way to pay switched on.", 400);
  const saved = read();
  // Orders waiting for payment and refunds still need the keys.
  const keyId = value.keyId || saved.keyId;
  if (keyId !== saved.keyId && !value.keySecret) throw new AppError("Enter the secret that belongs to this key ID.", 400);
  if (value.keySecret && !keyId) throw new AppError("Enter the key ID too.", 400);
  const secret = value.keySecret || (saved.keySecret && decrypt(saved.keySecret));
  if (value.online && !(keyId && secret)) throw new AppError("Enter your Razorpay key ID and secret to switch on online payment.", 400);
  // Wrong keys would only show up when a customer tries to pay.
  if (keyId && secret && (value.keySecret || (value.online && !saved.online))) {
    try {
      await razorpay.checkKeys({ keyId, keySecret: secret });
    } catch (problem) {
      const message = `${problem.message} Nothing was saved.`;
      throw problem.refused ? new AppError(message, 400) : razorpay.unavailable(message);
    }
  }
  const next = {
    cod: value.cod, online: value.online, keyId,
    keySecret: value.keySecret ? encrypt(value.keySecret) : saved.keySecret,
    webhookSecret: value.webhookSecret ? encrypt(value.webhookSecret) : saved.webhookSecret,
    updatedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const temp = `${FILE}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(next, null, 2), { mode: 0o600 });
  fs.renameSync(temp, FILE);
  cache = next;
  return overview();
};

// For the Clear Cache page: the file is read again when it's next needed.
const isInMemory = () => Boolean(cache);
const forget = () => { cache = undefined; };

module.exports = { isInMemory, forget, getKeys, getWebhookSecret, paymentMethods, overview, save };

const crypto = require("crypto");
const prisma = require("../../config/prisma.js");
const AppError = require("../../utils/appError.js");

/*
 * Customers can say no to bulk emails and SMS, with the link in each message
 * or on their account page. Order updates and password resets still arrive.
 */

const storeUrl = () =>
  (process.env.STORE_URL || (process.env.CLIENT_ORIGIN || "http://localhost:3000").split(",")[0]).trim().replace(/\/+$/, "");
const CODES = { E: "EMAIL", S: "SMS" };

const sign = (text) =>
  crypto.createHmac("sha256", process.env.JWT_SECRET).update(`unsubscribe:${text}`).digest("base64url").slice(0, 22);
// Signed, so nobody can unsubscribe someone else by guessing. It never expires.
const tokenFor = (userId, channel) => {
  const text = `${userId}.${channel[0]}`;
  return `${text}.${sign(text)}`;
};
const readToken = (token) => {
  const match = /^(\d{1,12})\.([ES])\.([\w-]{22})$/.exec(String(token ?? ""));
  if (!match || !crypto.timingSafeEqual(Buffer.from(match[3]), Buffer.from(sign(`${match[1]}.${match[2]}`)))) {
    throw new AppError("This unsubscribe link isn't complete. Open it from the message again.", 400);
  }
  return { userId: Number(match[1]), channel: CODES[match[2]] };
};

const unsubscribeLink = (userId, channel) => `${storeUrl()}/unsubscribe#${tokenFor(userId, channel)}`;
// Lets Gmail and others show their own "Unsubscribe" button. The one-click
// version needs the API's public address.
const unsubscribeHeaders = (userId) => {
  const api = (process.env.API_PUBLIC_URL || "").replace(/\/+$/, "");
  if (!api.startsWith("https://")) return { "List-Unsubscribe": `<${unsubscribeLink(userId, "EMAIL")}>` };
  return {
    "List-Unsubscribe": `<${api}/api/marketing/unsubscribe/one-click?token=${tokenFor(userId, "EMAIL")}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
};

const setOptOut = async (userId, channel, optedOut) => {
  if (!optedOut) return prisma.marketingOptOut.deleteMany({ where: { userId, channel } });
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) return null; // the account is gone: nothing left to stop
  return prisma.marketingOptOut.upsert({ where: { userId_channel: { userId, channel } }, create: { userId, channel }, update: {} });
};

const unsubscribe = async (token) => {
  const { userId, channel } = readToken(token);
  await setOptOut(userId, channel, true);
  return { channel };
};

/** { email: true, sms: true } means the customer gets offers. */
const getPreferences = async (userId) => {
  const rows = await prisma.marketingOptOut.findMany({ where: { userId: Number(userId) } });
  const out = new Set(rows.map((r) => r.channel));
  return { email: !out.has("EMAIL"), sms: !out.has("SMS") };
};
const savePreferences = async (userId, input = {}) => {
  for (const [name, channel] of [["email", "EMAIL"], ["sms", "SMS"]]) {
    if (typeof input?.[name] === "boolean") await setOptOut(Number(userId), channel, !input[name]);
  }
  return getPreferences(userId);
};

module.exports = { storeUrl, unsubscribeLink, unsubscribeHeaders, unsubscribe, getPreferences, savePreferences };

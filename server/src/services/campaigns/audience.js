const Joi = require("joi");
const prisma = require("../../config/prisma.js");
const AppError = require("../../utils/appError.js");
const { normalizePhone } = require("../notifications/phone.js");
const { TEST_DOMAINS } = require("../notifications/mailer.js");

/* Who a campaign goes to: active customers only, never blocked accounts,
 * admins, or customers who said no to offers on that channel. */

const COUNTED_ORDER = { status: { not: "CANCELLED" } };
const since = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
const SEGMENTS = {
  all: () => ({}),
  buyers: () => ({ orders: { some: COUNTED_ORDER } }),
  neverBought: () => ({ orders: { none: COUNTED_ORDER } }),
  recentBuyers: (days) => ({ orders: { some: { ...COUNTED_ORDER, createdAt: { gte: since(days) } } } }),
  lapsed: (days) => ({ AND: [
    { orders: { some: COUNTED_ORDER } },
    { orders: { none: { ...COUNTED_ORDER, createdAt: { gte: since(days) } } } },
  ] }),
  newCustomers: (days) => ({ createdAt: { gte: since(days) } }),
};
const WITH_DAYS = ["recentBuyers", "lapsed", "newCustomers"];

const audienceSchema = Joi.object({
  type: Joi.string().valid(...Object.keys(SEGMENTS)).required().messages({ "any.only": "Choose who to send to.", "any.required": "Choose who to send to." }),
  days: Joi.when("type", {
    is: Joi.valid(...WITH_DAYS),
    then: Joi.number().integer().min(1).max(3650).required().messages({ "any.required": "Enter the number of days.", "number.base": "Enter the number of days.", "number.min": "Enter at least 1 day.", "number.max": "Enter at most 3650 days." }),
    otherwise: Joi.any().strip(),
  }),
}).required();

const checkAudience = (input) => {
  const { value, error } = audienceSchema.validate(input, { stripUnknown: true });
  if (error) throw new AppError(error.details[0].message.replace(/"/g, ""), 400);
  return value;
};

/** Everyone the campaign would reach right now, and who is left out and why. */
const resolveAudience = async (channel, audience, db = prisma) => {
  const { type, days } = checkAudience(audience);
  const [users, optOuts] = await Promise.all([
    db.user.findMany({
      where: { role: "CUSTOMER", isEnabled: true, ...SEGMENTS[type](days) },
      select: { id: true, email: true, mobile: true },
      orderBy: { id: "asc" },
    }),
    db.marketingOptOut.findMany({ where: { channel }, select: { userId: true } }),
  ]);
  const out = new Set(optOuts.map((o) => o.userId));
  const seen = new Set();
  const recipients = [];
  const counts = { matched: users.length, optedOut: 0, noAddress: 0, demo: 0 };
  for (const user of users) {
    if (out.has(user.id)) { counts.optedOut += 1; continue; }
    const to = channel === "EMAIL" ? user.email : normalizePhone(user.mobile);
    if (!to || seen.has(to.toLowerCase())) { counts.noAddress += 1; continue; }
    seen.add(to.toLowerCase());
    if (TEST_DOMAINS.test(user.email)) counts.demo += 1;
    recipients.push({ userId: user.id, to });
  }
  return { recipients, counts: { ...counts, recipients: recipients.length } };
};

module.exports = { checkAudience, resolveAudience };

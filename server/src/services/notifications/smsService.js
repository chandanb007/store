const { paymentLabel } = require("../../helpers/paymentLabels.js");
const prisma = require("../../config/prisma.js");
const AppError = require("../../utils/appError.js");
const { queueSms, deliverSms, checkSmsProvider } = require("./smsSender.js");
const { record } = require("./deliveryQueue.js");
const { TEST_DOMAINS } = require("./mailer.js");
const { brandFrom } = require("./templates.js");
const { getChannels } = require("./notificationSettings.js");
const smsSettings = require("./smsSettings.js");
const { normalizePhone } = require("./phone.js");
const { getTheme } = require("../settingsService.js");
const { trackingUrl } = require("../../helpers/trackingLink.js");

/*
 * Customer SMS, for the same moments as the emails. Nothing is prepared or
 * sent while SMS is switched off on the admin Notifications page.
 */

const storeUrl = () =>
  (process.env.STORE_URL || (process.env.CLIENT_ORIGIN || "http://localhost:3000").split(",")[0]).trim().replace(/\/+$/, "");
const storeName = async () => brandFrom((await getTheme().catch(() => null))?.theme ?? {}).name;

// Anyone can type any name at sign-up, so a name can't carry a link or a
// message of its own to someone's phone.
const safeFirstName = (name) =>
  String(name ?? "").replace(/[^\p{L}\p{M} '-]/gu, "").trim().slice(0, 20).trim() || "there";

const customerValues = async (user) => ({
  storeName: await storeName(),
  firstName: safeFirstName(user?.firstName),
  storeLink: storeUrl(),
});
// "Rs.", not "₹": one ₹ would cut the room in an SMS from 160 to 70 characters.
const smsRupees = (n) => `Rs.${Number(n || 0).toLocaleString("en-IN")}`;
const orderValues = (order) => ({
  orderNumber: order.orderNumber,
  total: smsRupees(order.grandTotal),
  itemCount: String(order.items.reduce((n, i) => n + i.qty, 0)),
  paymentMethod: paymentLabel(order.payment),
  trackingLink: trackingUrl(order.orderNumber),
});

const compose = (template, values) => {
  const variables = {};
  const text = template.message.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name) => (variables[name] = values[name] ?? ""));
  return { text, variables, templateId: template.templateId };
};

// The whole-channel switch, then the switch of this one message.
const templateIfOn = async (event) => {
  if (!(await getChannels()).sms) return null;
  const template = await smsSettings.getSmsTemplate(event);
  if (template.enabled) return template;
  record({ channel: "sms", kind: event, to: "", status: "skipped", detail: "This SMS is switched off" });
  return null;
};
const recipient = (event, user, fallback) => {
  const to = normalizePhone(user?.mobile) || normalizePhone(fallback);
  if (!to) record({ channel: "sms", kind: event, to: user?.email ?? "", status: "skipped", detail: "No mobile number" });
  return to && { to, demo: TEST_DOMAINS.test(user?.email ?? "") };
};

const welcome = (userId) =>
  queueSms("welcome", async () => {
    const template = await templateIfOn("welcome");
    if (!template) return null;
    const user = await prisma.user.findUnique({ where: { id: Number(userId) }, select: { email: true, firstName: true, mobile: true } });
    const target = user && recipient("welcome", user);
    return target ? { ...target, ...compose(template, await customerValues(user)) } : null;
  });

const orderSms = (event, where, key, extra = {}) =>
  queueSms(event, async () => {
    const template = await templateIfOn(event);
    if (!template) return null;
    const order = await prisma.order.findUnique({
      where,
      select: {
        orderNumber: true, grandTotal: true, status: true, phone: true,
        user: { select: { email: true, firstName: true, mobile: true } },
        payment: { select: { paymentMethod: true } },
        items: { select: { qty: true } },
      },
    });
    if (!order) return null;
    // Cancelled meanwhile: don't announce a step that no longer happens.
    if (order.status === "CANCELLED" && !["orderPlaced", "CANCELLED_BY_CUSTOMER", "CANCELLED_BY_STORE"].includes(event)) return null;
    // The account's own number; the delivery phone when there is none.
    const target = recipient(event, order.user, order.phone);
    return target ? { ...target, ...compose(template, { ...(await customerValues(order.user)), ...orderValues(order), ...extra }) } : null;
  }, { key });

// ---------- the admin page ----------

const sampleValues = async () => ({
  ...(await customerValues({ firstName: "Asha" })),
  ...orderValues({ orderNumber: "ORD00001234", grandTotal: 4597, payment: { paymentMethod: "COD" }, items: [{ qty: 3 }] }),
  returnNumber: "RET00000012", refundAmount: smsRupees(1149),
});

/** Sends one sample SMS now. Works while SMS is off, to try things out first. */
const sendTest = async (event, phone) => {
  const template = await smsSettings.getSmsTemplate(event);
  const to = normalizePhone(phone);
  if (!to) throw new AppError("Enter the mobile number to send the test to.", 400);
  const kind = `test:${event}`;
  try {
    const result = await deliverSms({ to, ...compose(template, await sampleValues()) }, kind);
    record({ channel: "sms", kind, ...result });
    return result;
  } catch (error) {
    record({ channel: "sms", kind, to, status: "failed", detail: error.message });
    throw new AppError(`The SMS couldn't be sent: ${error.message}`, 422);
  }
};

const testProvider = async (input) => {
  const provider = await smsSettings.withSavedSecret(input);
  try {
    return { detail: await checkSmsProvider(provider) };
  } catch (error) {
    throw new AppError(error.message, 422);
  }
};

const overview = async () => ({
  provider: await smsSettings.getSmsProviderForAdmin(),
  templates: await smsSettings.getSmsTemplates(),
  sample: await sampleValues(),
});

module.exports = { smsRupees, customerValues, compose, welcome, orderSms, sendTest, testProvider, overview };

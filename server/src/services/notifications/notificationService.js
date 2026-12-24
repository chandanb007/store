const fs = require("fs");
const path = require("path");
const prisma = require("../../config/prisma.js");
const AppError = require("../../utils/appError.js");
const { queueMail, deliver, verifyProvider } = require("./mailer.js");
const { recentActivity, record } = require("./deliveryQueue.js");
const sms = require("./smsService.js");
const { brandFrom, welcomeEmail, orderPlacedEmail, statusEmail, returnEmail, passwordResetEmail, staffInviteEmail } = require("./templates.js");
const settings = require("./notificationSettings.js");
const { getTheme } = require("../settingsService.js");
const { trackingUrl } = require("../../helpers/trackingLink.js");
const { getInvoice, getCreditNote, invoiceReady } = require("../invoiceService.js");
const { company } = require("../businessService.js");
const { returnNumber } = require("../../helpers/returnHelper.js");
const { AREAS, areasOf } = require("../../helpers/permissions.js");

/*
 * Customer emails, and the SMS that go with them (smsService.js). welcome(),
 * orderPlaced() and statusChanged() return at once: messages are built and
 * sent in the background, and a failure never affects the sign-up or order.
 * Admins can switch off all emails, all SMS, or single messages. Password
 * reset emails are always sent: they're the only way back into an account.
 */

const storeUrl = () =>
  (process.env.STORE_URL || (process.env.CLIENT_ORIGIN || "http://localhost:3000").split(",")[0]).trim().replace(/\/+$/, "");
// Where email programs can load product photos from: the API's public address.
const imageBase = () =>
  (process.env.MAIL_IMAGE_BASE_URL || process.env.API_PUBLIC_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/+$/, "");
const SERVER_ROOT = path.join(__dirname, "../../..");
// orderPlaced() knows only the number, statusChanged() only the id: both use the same key.
const orderKey = (orderId) => `order:ORD${String(orderId).padStart(8, "0")}`;

const brand = async () => brandFrom((await getTheme().catch(() => null))?.theme ?? {});

const links = (orderNumber) => ({
  store: storeUrl(),
  orders: `${storeUrl()}/account?tab=orders`,
  track: orderNumber ? trackingUrl(orderNumber) : storeUrl(),
});

// The order with its items, their options and photos, ready for a template.
const loadOrder = async (where) => {
  const order = await prisma.order.findUnique({
    where,
    include: {
      user: { select: { email: true, firstName: true } },
      payment: true,
      items: {
        orderBy: { id: "asc" },
        include: {
          variant: { include: { variantValues: { include: { value: { include: { variantType: true } } } } } },
          product: {
            select: {
              productMedia: {
                where: { isPrimary: true, owner: "PRODUCT" },
                take: 1,
                select: { media: { select: { url: true } } },
              },
            },
          },
        },
      },
    },
  });
  if (!order) return null;
  order.items = order.items.map((item) => {
    const stored = item.product?.productMedia?.[0]?.media?.url;
    // Only photos that exist: a missing file would show as a broken image.
    const url = stored && fs.existsSync(path.join(SERVER_ROOT, stored.replace(/\\/g, "/"))) ? stored : null;
    return {
      ...item,
      options: (item.variant?.variantValues ?? []).map((v) => `${v.value.variantType.name}: ${v.value.value}`).join(", "),
      imageUrl: url ? `${imageBase()}/${url.replace(/\\/g, "/").replace(/^\/+/, "")}?w=240` : null,
    };
  });
  return order;
};

const invoiceAttachment = async (order) => {
  if (!invoiceReady(order)) return []; // a GST invoice comes with the "shipped" email
  try {
    const { pdf, invoiceNumber } = await getInvoice(order.id, { role: "ADMIN" });
    return [{ filename: `Invoice-${invoiceNumber}.pdf`, content: Buffer.from(pdf), contentType: "application/pdf" }];
  } catch (error) {
    console.warn(`[mail] invoice for order ${order.id} not attached: ${error.message}`);
    return [];
  }
};

// One email from its template and data.
const render = async (event, data, copy) => {
  const b = await brand();
  if (event === "welcome") return welcomeEmail(b, { ...data, links: links(), copy });
  if (event === "passwordReset") return passwordResetEmail(b, { ...data, links: links(), copy });
  if (event === "orderPlaced") return orderPlacedEmail(b, { ...data, links: links(data.order.orderNumber), copy });
  if (event.startsWith("RETURN_")) return returnEmail(b, { ...data, event, links: links(data.order.orderNumber), copy });
  return statusEmail(b, { ...data, event, links: links(data.order.orderNumber), copy });
};

const emailOff = async () => !(await settings.getChannels()).email;
const skipped = (kind, to) => {
  record({ kind, to, status: "skipped", detail: "This email is switched off" });
  return null;
};

const welcome = (userId) => {
  sms.welcome(userId);
  queueMail("welcome", async () => {
    if (await emailOff()) return null;
    const user = await prisma.user.findUnique({ where: { id: Number(userId) }, select: { email: true, firstName: true } });
    if (!user) return null;
    const copy = await settings.getTemplate("welcome");
    if (!copy.enabled) return skipped("welcome", user.email);
    return { to: user.email, ...(await render("welcome", { user }, copy)) };
  });
};

// The link goes in the part after #, which browsers never send to any server
// (so it can't end up in server logs or be passed on to other sites).
const resetLink = (token) => `${storeUrl()}/reset-password#token=${encodeURIComponent(token)}`;
const minutes = (n) => `${n} minutes`;

const passwordReset = (userId, token, expiresInMinutes) =>
  queueMail("passwordReset", async () => {
    const user = await prisma.user.findUnique({ where: { id: Number(userId) }, select: { email: true, firstName: true } });
    if (!user) return null;
    const copy = await settings.getTemplate("passwordReset");
    return { to: user.email, ...(await render("passwordReset", { user, link: resetLink(token), expiresIn: minutes(expiresInMinutes) }, copy)) };
  });

// Someone was given a staff account: a link to choose their password. Always
// sent, like password resets. "welcome" makes the page greet them.
const staffInviteLink = (token) => `${resetLink(token)}&welcome=1`;
const staffInvite = (userId, token, days) =>
  queueMail("staffInvite", async () => {
    const user = await prisma.user.findUnique({ where: { id: Number(userId) }, select: { email: true, firstName: true, role: true, permissions: true } });
    if (user?.role !== "STAFF") return null;
    const areas = areasOf(user);
    return {
      to: user.email,
      ...staffInviteEmail(await brand(), { user, link: staffInviteLink(token), days, areas: AREAS.filter((a) => areas.includes(a.key)).map((a) => a.label), links: links() }),
    };
  });

const orderPlaced = (orderNumber) => {
  sms.orderSms("orderPlaced", { orderNumber }, `order:${orderNumber}`);
  queueMail("orderPlaced", async () => {
    if (await emailOff()) return null;
    const order = await loadOrder({ orderNumber });
    if (!order?.user?.email) return null;
    const copy = await settings.getTemplate("orderPlaced");
    if (!copy.enabled) return skipped("orderPlaced", order.user.email);
    const attachments = await invoiceAttachment(order);
    return { to: order.user.email, ...(await render("orderPlaced", { order, hasInvoice: attachments.length > 0 }, copy)), attachments };
  }, { key: `order:${orderNumber}` });
};

const STATUS_EVENTS = ["PAID", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"];

// Sent when an order moves to a status customers care about.
const statusChanged = (orderId, status, { cancelledByCustomer = false, unpaid = false } = {}) => {
  if (!STATUS_EVENTS.includes(status)) return;
  const event = status === "CANCELLED" ? (unpaid ? "CANCELLED_UNPAID" : cancelledByCustomer ? "CANCELLED_BY_CUSTOMER" : "CANCELLED_BY_STORE") : status;
  if (!unpaid) sms.orderSms(event, { id: Number(orderId) }, orderKey(orderId));
  queueMail(event, async () => {
    if (await emailOff()) return null;
    const order = await loadOrder({ id: Number(orderId) });
    if (!order?.user?.email) return null;
    // Cancelled meanwhile: don't announce a step that no longer happens.
    if (order.status === "CANCELLED" && status !== "CANCELLED") return null;
    const copy = await settings.getTemplate(event);
    if (!copy.enabled) return skipped(event, order.user.email);
    const attachments = status === "DELIVERED" || (status === "SHIPPED" && order.sellerGstin) ? await invoiceAttachment(order) : [];
    return { to: order.user.email, ...(await render(event, { order, hasInvoice: attachments.length > 0 }, copy)), attachments };
  }, { key: orderKey(orderId) });
};

const REFUND_WAYS = { UPI: "UPI", BANK: "bank transfer", CASH: "cash", OTHER: "another way", RAZORPAY: "online payment, the way you paid" };

// RETURN_REQUESTED, RETURN_APPROVED, RETURN_REJECTED or RETURN_REFUNDED
const returnChanged = async (returnId, event) => {
  const found = await prisma.returnRequest.findUnique({ where: { id: returnId }, include: { items: true } }).catch(() => null);
  if (!found) return;
  const number = returnNumber(returnId);
  const key = orderKey(found.orderId);
  if (event !== "RETURN_REQUESTED") {
    sms.orderSms(event, { id: found.orderId }, key, { returnNumber: number, refundAmount: sms.smsRupees(found.refundAmount) });
  }
  queueMail(event, async () => {
    if (await emailOff()) return null;
    const order = await loadOrder({ id: found.orderId });
    if (!order?.user?.email) return null;
    const copy = await settings.getTemplate(event);
    if (!copy.enabled) return skipped(event, order.user.email);
    const seller = company();
    const request = {
      number, storeNote: found.storeNote, refundAmount: found.refundAmount, refundReference: found.refundReference,
      refundMethod: REFUND_WAYS[found.refundMethod], sendTo: [seller.name, seller.address, seller.state].filter(Boolean).join("\n"),
      items: found.items.map((item) => ({ qty: item.qty, title: order.items.find((line) => line.id === item.orderItemId)?.productTitle ?? "" })),
    };
    const attachments = [];
    if (event === "RETURN_REFUNDED" && found.creditNoteNumber) {
      try {
        const { pdf, number: note } = await getCreditNote(returnId, { role: "ADMIN" });
        attachments.push({ filename: `Credit-note-${note}.pdf`, content: Buffer.from(pdf), contentType: "application/pdf" });
      } catch (error) {
        console.warn(`[mail] credit note for return ${returnId} not attached: ${error.message}`);
      }
    }
    return { to: order.user.email, ...(await render(event, { order, request, hasCreditNote: attachments.length > 0 }, copy)), attachments };
  }, { key });
};

// ---------- the admin Notifications page ----------

// Made-up data for previews and test emails: no real customer appears in them.
const sampleOrder = () => ({
  id: 0, orderNumber: "ORD00001234", createdAt: new Date(), status: "PENDING",
  fullName: "Asha Verma", phone: "98765 43210", addressLine1: "12, Lake View Apartments", addressLine2: "MG Road",
  city: "Pune", state: "Maharashtra", postalCode: "411001", country: "India",
  subtotal: 4797, discount: 300, couponCode: "WELCOME10", shippingCharge: 100, grandTotal: 4597,
  user: { email: "asha.verma@example.com", firstName: "Asha" },
  payment: { paymentMethod: "COD", paymentStatus: "PENDING" },
  items: [
    { productTitle: "Handwoven Cotton Throw", variantSku: "THROW-IND-L", options: "Colour: Indigo, Size: L", qty: 1, unitPrice: 2499, totalPrice: 2499, imageUrl: null },
    { productTitle: "Brass Table Lamp", variantSku: "LAMP-BRS-01", options: "Finish: Antique", qty: 2, unitPrice: 1149, totalPrice: 2298, imageUrl: null },
  ],
});

/** The email as a customer would see it, with the given (unsaved) wording. */
const preview = async (event, template) => {
  const copy = template
    ? settings.validateTemplate(event, { enabled: true, ...template })
    : await settings.getTemplate(event);
  const data = {
    order: sampleOrder(),
    user: { email: "asha.verma@example.com", firstName: "Asha" },
    hasInvoice: ["orderPlaced", "DELIVERED"].includes(event),
    request: {
      number: "RET00000012", storeNote: event === "RETURN_REJECTED" ? "The lamp shows signs of use." : "Please include the original box.",
      refundAmount: 1149, refundMethod: "UPI", refundReference: "512345678901", sendTo: [company().name, company().address].filter(Boolean).join("\n"),
      items: [{ qty: 1, title: "Brass Table Lamp" }],
    },
    // A link that doesn't work, so a forwarded preview can't reset anything.
    link: `${storeUrl()}/reset-password#token=sample-link-for-preview`,
    expiresIn: minutes(30),
  };
  return render(event, data, copy);
};

/** Sends one sample email now and reports the result (errors included). */
const sendTest = async (event, to) => {
  if (!settings.EVENT_KEYS.includes(event)) throw new AppError("Unknown notification.", 404);
  const email = await preview(event);
  try {
    const result = await deliver({ to, ...email, subject: `[Test] ${email.subject}` }, `test:${event}`);
    record({ kind: `test:${event}`, ...result });
    return result;
  } catch (error) {
    record({ kind: `test:${event}`, to, status: "failed", detail: error.message });
    throw new AppError(`The email couldn't be sent: ${error.message}`, 422);
  }
};

/** Checks the given provider settings (or the saved ones) can connect and sign in. */
const testConnection = async (input) => {
  const saved = await settings.getProvider();
  const provider = input
    ? { ...saved, ...input, pass: input.pass === undefined || input.pass === null ? saved.pass : input.pass }
    : saved;
  if (provider.mode !== "smtp") {
    return { ok: true, detail: "Outbox mode: emails are saved to server/data/outbox, nothing is sent." };
  }
  if (!provider.host) throw new AppError("Enter the SMTP server.", 400);
  try {
    await verifyProvider({ ...provider, port: Number(provider.port) || 587 });
    return { ok: true, detail: `Connected to ${provider.host}:${provider.port}. The server accepted the connection${provider.user ? " and login" : ""}.` };
  } catch (error) {
    throw new AppError(`Couldn't connect: ${error.message}`, 422);
  }
};

const overview = async () => ({
  channels: await settings.getChannels(),
  sms: await sms.overview(),
  provider: await settings.getProviderForAdmin(),
  templates: await settings.getTemplates(),
  activity: recentActivity(),
});

module.exports = { welcome, passwordReset, staffInvite, staffInviteLink, orderPlaced, statusChanged, returnChanged, preview, sendTest, testConnection, overview };

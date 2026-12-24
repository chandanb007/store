const Joi = require("joi");
const AppError = require("../../utils/appError.js");
const { store } = require("./notificationSettings.js");
const { normalizePhone } = require("./phone.js");

/*
 * What admins set for SMS: the provider and the wording of each message.
 * Kept with the email settings in server/data/notifications.json. The API key
 * is stored encrypted and is never sent back to the browser.
 * The on/off switch for the whole channel is in notificationSettings.js.
 */

const CUSTOMER = ["storeName", "firstName", "storeLink"];
const ORDER = [...CUSTOMER, "orderNumber", "total", "itemCount", "paymentMethod", "trackingLink"];

// There is no password reset SMS: the link is too long, and phone numbers
// aren't verified, so it could reach someone else.
const SMS_EVENTS = [
  { key: "welcome", name: "Welcome", when: "A customer creates an account with a mobile number", placeholders: CUSTOMER,
    message: "Hi {{firstName}}, welcome to {{storeName}}! Your account is ready." },
  { key: "orderPlaced", name: "Order confirmation", when: "A customer places an order", placeholders: ORDER,
    message: "Hi {{firstName}}, your order {{orderNumber}} for {{total}} is confirmed. Thank you for shopping with {{storeName}}." },
  { key: "PAID", name: "Payment received", when: "An order is marked Paid", placeholders: ORDER,
    message: "We've received your payment of {{total}} for order {{orderNumber}}. - {{storeName}}" },
  { key: "PROCESSING", name: "Order being packed", when: "An order is marked Processing", placeholders: ORDER,
    message: "Your order {{orderNumber}} is being packed. We'll let you know when it ships. - {{storeName}}" },
  { key: "SHIPPED", name: "Order shipped", when: "An order is marked Shipped", placeholders: ORDER,
    message: "Good news! Your order {{orderNumber}} has shipped and is on its way. - {{storeName}}" },
  { key: "DELIVERED", name: "Order delivered", when: "An order is marked Delivered", placeholders: ORDER,
    message: "Your order {{orderNumber}} has been delivered. Thank you for shopping with {{storeName}}." },
  { key: "CANCELLED_BY_CUSTOMER", name: "Cancelled by the customer", when: "A customer cancels their order", placeholders: ORDER,
    message: "As you asked, your order {{orderNumber}} has been cancelled. - {{storeName}}" },
  { key: "CANCELLED_BY_STORE", name: "Cancelled by the store", when: "An admin cancels an order", placeholders: ORDER,
    message: "We're sorry, your order {{orderNumber}} had to be cancelled. Please contact us for help. - {{storeName}}" },
  { key: "RETURN_APPROVED", name: "Return approved", when: "You approve a return", placeholders: [...ORDER, "returnNumber"],
    message: "Your return {{returnNumber}} is approved. Please send the items back; the address is in your account. - {{storeName}}" },
  { key: "RETURN_REJECTED", name: "Return not accepted", when: "You reject a return", placeholders: [...ORDER, "returnNumber"],
    message: "We can't accept your return {{returnNumber}}. The reason is in your account. - {{storeName}}" },
  { key: "RETURN_REFUNDED", name: "Refund sent", when: "You record a refund for a return", placeholders: [...ORDER, "returnNumber", "refundAmount"],
    message: "We've refunded {{refundAmount}} for your return {{returnNumber}}. - {{storeName}}" },
];
const eventFor = (key) => {
  const event = SMS_EVENTS.find((e) => e.key === key);
  if (!event) throw new AppError("Unknown SMS notification.", 404);
  return event;
};
const invalid = (error) => new AppError(error.details[0].message.replace(/"/g, ""), 400);

// ---------- provider ----------

/** Provider settings as the sender uses them (API key decrypted). */
const getSmsProvider = async () => {
  const p = (await store.read()).sms.provider;
  const secret = p.secret ? store.decrypt(p.secret) : "";
  return {
    name: p.name || "outbox",
    senderId: p.senderId || "",
    entityId: p.entityId || "",
    accountSid: p.accountSid || "",
    from: p.from || "",
    redirectTo: p.redirectTo || "",
    secret: secret || "",
    secretFor: p.secretFor || "",
    secretUnreadable: Boolean(p.secret && secret === null),
  };
};
/** For the admin page: never the key itself. */
const getSmsProviderForAdmin = async () => {
  const { secret, ...rest } = await getSmsProvider();
  return { ...rest, hasSecret: Boolean(secret) };
};

const forProviders = (names, rule) => Joi.when("name", { is: Joi.valid(...names), then: rule, otherwise: Joi.any().strip() });
const providerSchema = Joi.object({
  name: Joi.string().valid("outbox", "fast2sms", "msg91", "twilio").required(),
  // Left out (or null): keep the saved key, if it belongs to the same provider.
  secret: Joi.string().trim().allow("", null).max(500),
  senderId: forProviders(["fast2sms"], Joi.string().trim().pattern(/^[A-Za-z0-9]{3,6}$/).required()
    .messages({ "string.empty": "Enter your sender ID.", "any.required": "Enter your sender ID.", "string.pattern.base": "The sender ID is 3 to 6 letters, as approved on DLT." })),
  entityId: forProviders(["fast2sms"], Joi.string().trim().pattern(/^\d{8,30}$/).allow("")
    .messages({ "string.pattern.base": "The DLT entity ID contains only digits." })),
  accountSid: forProviders(["twilio"], Joi.string().trim().pattern(/^AC[0-9a-fA-F]{32}$/).required()
    .messages({ "string.empty": "Enter the Account SID.", "any.required": "Enter the Account SID.", "string.pattern.base": "The Account SID starts with AC and has 34 characters." })),
  from: forProviders(["twilio"], Joi.string().trim().pattern(/^(\+[1-9]\d{6,14}|MG[0-9a-fA-F]{32}|(?=.*[A-Za-z])[A-Za-z0-9 ]{1,11})$/).required()
    .messages({ "string.empty": "Enter who the SMS comes from.", "any.required": "Enter who the SMS comes from.", "string.pattern.base": "Use a number like +14155550100, a sender ID of up to 11 letters, or a Messaging Service SID starting with MG." })),
  redirectTo: Joi.string().trim().allow("").max(20),
});

const checkProvider = (input) => {
  const { value, error } = providerSchema.validate(input ?? {}, { abortEarly: true, stripUnknown: true });
  if (error) throw invalid(error);
  if (value.redirectTo) {
    const phone = normalizePhone(value.redirectTo);
    if (!phone) throw new AppError("The test phone isn't a valid mobile number.", 400);
    value.redirectTo = phone;
  }
  return value;
};

const saveSmsProvider = async (input) => {
  const { secret, ...value } = checkProvider(input);
  await store.update((settings) => {
    const saved = settings.sms.provider;
    // A key is only ever used with the provider it was entered for.
    const keep = !secret && (value.name === "outbox" || saved.secretFor === value.name);
    const next = keep
      ? { secret: saved.secret, secretFor: saved.secretFor }
      : secret && value.name !== "outbox" ? { secret: store.encrypt(secret), secretFor: value.name } : {};
    if (value.name !== "outbox" && !next.secret) throw new AppError("Enter the API key for this provider.", 400);
    settings.sms.provider = { ...value, ...next, updatedAt: new Date().toISOString() };
  });
  return getSmsProviderForAdmin();
};

/** Unsaved settings from the form, with the saved key filled in when it fits. */
const withSavedSecret = async (input) => {
  const saved = await getSmsProvider();
  if (!input) return saved;
  const value = checkProvider(input);
  return { ...value, secret: value.secret || (saved.secretFor === value.name ? saved.secret : "") };
};

// ---------- templates ----------

const templateSchema = Joi.object({
  enabled: Joi.boolean().required(),
  message: Joi.string().trim().min(1).max(480).required()
    .messages({ "string.empty": "The message can't be empty.", "string.max": "Keep the message under 480 characters." }),
  templateId: Joi.string().trim().pattern(/^[A-Za-z0-9_-]{1,60}$/).allow("").default("")
    .messages({ "string.pattern.base": "The template ID contains only letters and digits." }),
});

const getSmsTemplate = async (key) => {
  const event = eventFor(key);
  const saved = (await store.read()).sms.templates[key] || {};
  return { enabled: true, message: event.message, templateId: "", ...saved, customized: Boolean(saved.message && saved.message !== event.message) };
};
const getSmsTemplates = () =>
  Promise.all(SMS_EVENTS.map(async ({ message, ...event }) => ({
    ...event, defaults: { message }, ...(await getSmsTemplate(event.key)),
  })));

const saveSmsTemplate = async (key, input) => {
  const event = eventFor(key);
  const { value, error } = templateSchema.validate(input ?? {}, { abortEarly: true, stripUnknown: true });
  if (error) throw invalid(error);
  store.checkPlaceholders(event, value, ["message"]);
  await store.update((settings) => {
    settings.sms.templates[key] = { ...value, updatedAt: new Date().toISOString() };
  });
  return getSmsTemplate(key);
};
/** Back to the original wording. The on/off choice and template ID stay. */
const resetSmsTemplate = async (key) => {
  const event = eventFor(key);
  await store.update((settings) => {
    const saved = settings.sms.templates[key];
    if (saved) settings.sms.templates[key] = { ...saved, message: event.message, updatedAt: new Date().toISOString() };
  });
  return getSmsTemplate(key);
};

module.exports = {
  SMS_EVENTS,
  getSmsProvider, getSmsProviderForAdmin, saveSmsProvider, withSavedSecret,
  getSmsTemplate, getSmsTemplates, saveSmsTemplate, resetSmsTemplate,
};

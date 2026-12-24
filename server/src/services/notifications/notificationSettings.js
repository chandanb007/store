const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const Joi = require("joi");
const AppError = require("../../utils/appError.js");
const { contact } = require("../businessService.js");

/*
 * What admins set on the Notifications page: the mail provider and the
 * wording of each email. Kept in server/data/notifications.json (not in Git).
 * The SMTP password is stored encrypted and is never sent back to the browser.
 * Anything not set here falls back to .env (SMTP_HOST, MAIL_FROM, ...).
 */
const SETTINGS_FILE =
  process.env.NOTIFICATION_SETTINGS_FILE || path.join(__dirname, "../../../data/notifications.json");

// ---------- the emails and their default wording ----------

const PLACEHOLDERS = {
  common: ["storeName", "firstName", "email"],
  order: ["orderNumber", "total", "itemCount", "paymentMethod"],
};

const EVENTS = [
  {
    key: "welcome", name: "Welcome email", when: "A customer creates an account",
    placeholders: PLACEHOLDERS.common,
    defaults: {
      subject: "Welcome to {{storeName}}, {{firstName}}!",
      heading: "Welcome, {{firstName}}!",
      message: "Thanks for joining {{storeName}}. Your account is ready to use with {{email}}.",
      button: "Start shopping",
    },
  },
  {
    key: "passwordReset", name: "Password reset", when: "A customer asks to reset a forgotten password",
    // Can't be switched off: without it, nobody could get back into their account.
    required: true,
    placeholders: [...PLACEHOLDERS.common, "expiresIn"],
    defaults: {
      subject: "Reset your {{storeName}} password",
      heading: "Reset your password",
      message: "Hi {{firstName}}, we got a request to reset the password for {{email}}. Use the button below to choose a new one. The link works for {{expiresIn}} and only once.",
      button: "Choose a new password",
    },
  },
  {
    key: "orderPlaced", name: "Order confirmation", when: "A customer places an order, or pays for it if they pay online (invoice attached, unless you charge GST: then it comes when the order ships)",
    placeholders: [...PLACEHOLDERS.common, ...PLACEHOLDERS.order],
    defaults: {
      subject: "Order confirmed: {{orderNumber}}",
      heading: "Thank you, {{firstName}}! Your order is confirmed.",
      message: "We've received your order and will start packing it soon. We'll email you as soon as it ships.",
      button: "Track your order",
    },
  },
  {
    key: "PAID", name: "Payment received", when: "An order is marked Paid",
    placeholders: [...PLACEHOLDERS.common, ...PLACEHOLDERS.order],
    defaults: {
      subject: "Payment received: {{orderNumber}}",
      heading: "We've received your payment",
      message: "Thanks! Your payment of {{total}} is confirmed and your order is in the queue to be packed.",
      button: "Track your order",
    },
  },
  {
    key: "PROCESSING", name: "Order being packed", when: "An order is marked Processing",
    placeholders: [...PLACEHOLDERS.common, ...PLACEHOLDERS.order],
    defaults: {
      subject: "We're packing your order: {{orderNumber}}",
      heading: "Your order is being packed",
      message: "Good news: we're getting your items ready. We'll email you again when it ships.",
      button: "Track your order",
    },
  },
  {
    key: "SHIPPED", name: "Order shipped", when: "An order is marked Shipped",
    placeholders: [...PLACEHOLDERS.common, ...PLACEHOLDERS.order],
    defaults: {
      subject: "Your order is on its way: {{orderNumber}}",
      heading: "Your order has shipped! 🚚",
      message: "Your parcel has left us and is on its way to you. Use the button below to follow it.",
      button: "Track your order",
    },
  },
  {
    key: "DELIVERED", name: "Order delivered", when: "An order is marked Delivered (invoice attached)",
    placeholders: [...PLACEHOLDERS.common, ...PLACEHOLDERS.order],
    defaults: {
      subject: "Your order has been delivered: {{orderNumber}}",
      heading: "Delivered! We hope you love it",
      message: "Your order has been delivered. If anything isn't right, just reply to this email.",
      button: "Rate your items",
    },
  },
  {
    key: "CANCELLED_BY_CUSTOMER", name: "Cancelled by the customer", when: "A customer cancels their order",
    placeholders: [...PLACEHOLDERS.common, ...PLACEHOLDERS.order],
    defaults: {
      subject: "Your order has been cancelled: {{orderNumber}}",
      heading: "Your order has been cancelled",
      message: "As you asked, we've cancelled order {{orderNumber}}. It won't be delivered.",
      button: "Continue shopping",
    },
  },
  {
    key: "CANCELLED_BY_STORE", name: "Cancelled by the store", when: "An admin cancels an order",
    placeholders: [...PLACEHOLDERS.common, ...PLACEHOLDERS.order],
    defaults: {
      subject: "Your order has been cancelled: {{orderNumber}}",
      heading: "Your order has been cancelled",
      message: "We're sorry, we had to cancel order {{orderNumber}}. Reply to this email if you'd like to know more.",
      button: "Continue shopping",
    },
  },
  {
    key: "CANCELLED_UNPAID", name: "Not paid in time", when: "An online order is cancelled because it wasn't paid within 30 minutes",
    placeholders: [...PLACEHOLDERS.common, ...PLACEHOLDERS.order],
    defaults: {
      subject: "Your order wasn't paid: {{orderNumber}}",
      heading: "Your order has been cancelled",
      message: "We didn't get a payment for order {{orderNumber}}, so we've cancelled it. If you still want the items, just order them again. If any money was taken, it's sent back to you automatically.",
      button: "Continue shopping",
    },
  },
  {
    key: "RETURN_REQUESTED", name: "Return requested", when: "A customer asks to return something",
    placeholders: [...PLACEHOLDERS.common, "orderNumber", "returnNumber"],
    defaults: {
      subject: "We've got your return request: {{returnNumber}}",
      heading: "We've got your return request",
      message: "Hi {{firstName}}, we'll look at your request for order {{orderNumber}} and email you our answer. Please keep the items until then.",
      button: "See your return",
    },
  },
  {
    key: "RETURN_APPROVED", name: "Return approved", when: "You approve a return (shows where to send it)",
    placeholders: [...PLACEHOLDERS.common, "orderNumber", "returnNumber"],
    defaults: {
      subject: "Your return is approved: {{returnNumber}}",
      heading: "Your return is approved",
      message: "Please pack the items well and write {{returnNumber}} on the parcel. We'll refund you once we have them.",
      button: "See your return",
    },
  },
  {
    key: "RETURN_REJECTED", name: "Return not accepted", when: "You reject a return (shows your reason)",
    placeholders: [...PLACEHOLDERS.common, "orderNumber", "returnNumber"],
    defaults: {
      subject: "About your return: {{returnNumber}}",
      heading: "We can't accept this return",
      message: "Hi {{firstName}}, we've looked at your return request for order {{orderNumber}} and can't accept it. Reply to this email if you have questions.",
      button: "See your return",
    },
  },
  {
    key: "RETURN_REFUNDED", name: "Refund sent", when: "You record a refund for a return",
    placeholders: [...PLACEHOLDERS.common, "orderNumber", "returnNumber", "refundAmount"],
    defaults: {
      subject: "Your refund of {{refundAmount}}: {{returnNumber}}",
      heading: "We've refunded {{refundAmount}}",
      message: "Hi {{firstName}}, we've sent your refund for order {{orderNumber}}. It can take a few working days to reach your account.",
      button: "See your order",
    },
  },
];
const EVENT_KEYS = EVENTS.map((e) => e.key);

// ---------- encrypting the SMTP password ----------

const key = () =>
  crypto.createHash("sha256").update(`notification-settings:${process.env.SETTINGS_SECRET || process.env.JWT_SECRET}`).digest();
const encrypt = (text) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(String(text), "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64url")).join(".");
};
const decrypt = (stored) => {
  try {
    const [iv, tag, data] = String(stored).split(".").map((p) => Buffer.from(p, "base64url"));
    const decipher = crypto.createDecipheriv("aes-256-gcm", key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return null; // the secret changed: the admin has to enter the password again
  }
};

// ---------- reading and saving ----------

let cache = null;
const read = async () => {
  if (cache) return cache;
  try {
    cache = JSON.parse(await fs.readFile(SETTINGS_FILE, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") console.error(`[mail] ${SETTINGS_FILE} couldn't be read: ${error.message}`);
    cache = {};
  }
  cache.provider ??= {};
  cache.templates ??= {};
  cache.sms ??= {};
  cache.sms.provider ??= {};
  cache.sms.templates ??= {};
  return cache;
};
const write = async (settings) => {
  await fs.mkdir(path.dirname(SETTINGS_FILE), { recursive: true });
  const tmp = `${SETTINGS_FILE}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(settings, null, 2), { mode: 0o600 });
  await fs.rename(tmp, SETTINGS_FILE);
  cache = settings;
  listeners.forEach((fn) => fn());
};
// One change at a time, so two quick saves can't undo each other.
let saving = Promise.resolve();
const update = (change) => {
  const run = saving.then(async () => {
    const settings = structuredClone(await read());
    change(settings);
    await write(settings);
  });
  saving = run.catch(() => {});
  return run;
};
const listeners = new Set();
const onChange = (fn) => listeners.add(fn);

// ---------- switching a whole channel on or off ----------

/** Email is on until an admin switches it off; SMS is off until switched on. */
const getChannels = async () => {
  const settings = await read();
  return { email: settings.emailEnabled ?? true, sms: settings.sms.enabled ?? false };
};
const saveChannels = async (input) => {
  const { value, error } = Joi.object({ email: Joi.boolean().strict(), sms: Joi.boolean().strict() }).min(1).validate(input ?? {});
  if (error) throw new AppError("Choose whether to switch the channel on or off.", 400);
  await update((settings) => {
    if (value.email !== undefined) settings.emailEnabled = value.email;
    if (value.sms !== undefined) settings.sms.enabled = value.sms;
  });
  return getChannels();
};

/** Provider settings as the mailer uses them (password decrypted). */
const getProvider = async () => {
  const p = (await read()).provider;
  const fromEnv = !p.mode;
  return {
    mode: p.mode || (process.env.SMTP_HOST ? "smtp" : "outbox"),
    host: fromEnv ? process.env.SMTP_HOST || "" : p.host || "",
    port: Number(fromEnv ? process.env.SMTP_PORT : p.port) || 587,
    secure: fromEnv ? (process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "TRUE" : null) : p.secure ?? null,
    user: fromEnv ? process.env.SMTP_USER || "" : p.user || "",
    pass: fromEnv ? process.env.SMTP_PASS || "" : p.pass ? decrypt(p.pass) : "",
    passUnreadable: Boolean(!fromEnv && p.pass && decrypt(p.pass) === null),
    fromName: p.fromName || contact().name || "",
    fromEmail: p.fromEmail || process.env.MAIL_FROM_EMAIL || process.env.COMPANY_EMAIL || "",
    replyTo: p.replyTo ?? process.env.MAIL_REPLY_TO ?? "",
    redirectTo: p.redirectTo ?? process.env.MAIL_REDIRECT_TO ?? "",
    fromEnv,
  };
};

/** Provider settings for the admin page: never the password itself. */
const getProviderForAdmin = async () => {
  const { pass, ...rest } = await getProvider();
  return { ...rest, hasPassword: Boolean(pass) };
};

const providerSchema = Joi.object({
  mode: Joi.string().valid("outbox", "smtp").required(),
  host: Joi.when("mode", {
    is: "smtp",
    then: Joi.string().trim().hostname().max(253).required().messages({ "any.required": "Enter the SMTP server.", "string.empty": "Enter the SMTP server.", "string.hostname": "The SMTP server should look like smtp.example.com." }),
    otherwise: Joi.string().trim().allow("").max(253),
  }),
  port: Joi.number().integer().min(1).max(65535).default(587).messages({ "number.base": "The port must be a number." }),
  secure: Joi.boolean().allow(null).default(null),
  user: Joi.string().trim().allow("").max(254),
  // Left out (or null): keep the saved password. "": remove it.
  pass: Joi.string().allow("", null).max(500),
  fromName: Joi.string().trim().allow("").max(100),
  fromEmail: Joi.when("mode", {
    is: "smtp",
    then: Joi.string().trim().email({ tlds: false }).required().messages({ "any.required": "Enter the address emails are sent from.", "string.empty": "Enter the address emails are sent from.", "string.email": "The sender address isn't a valid email." }),
    otherwise: Joi.string().trim().email({ tlds: false }).allow(""),
  }),
  replyTo: Joi.string().trim().email({ tlds: false }).allow("").messages({ "string.email": "The reply-to address isn't a valid email." }),
  redirectTo: Joi.string().trim().email({ tlds: false }).allow("").messages({ "string.email": "The test inbox isn't a valid email." }),
});

const saveProvider = async (input = {}) => {
  const { value, error } = providerSchema.validate(input, { abortEarly: true, stripUnknown: true });
  if (error) throw new AppError(error.details[0].message.replace(/"/g, ""), 400);
  await update((settings) => {
    const saved = settings.provider || {};
    const { pass, ...rest } = value;
    settings.provider = {
      ...rest,
      pass: pass === undefined || pass === null ? saved.pass ?? (saved.mode ? undefined : process.env.SMTP_PASS ? encrypt(process.env.SMTP_PASS) : undefined) : pass === "" ? undefined : encrypt(pass),
      updatedAt: new Date().toISOString(),
    };
  });
  return getProviderForAdmin();
};

// ---------- templates ----------

const templateSchema = Joi.object({
  enabled: Joi.boolean().required(),
  subject: Joi.string().trim().min(1).max(200).required().messages({ "string.empty": "The subject can't be empty." }),
  heading: Joi.string().trim().min(1).max(200).required().messages({ "string.empty": "The heading can't be empty." }),
  message: Joi.string().trim().min(1).max(3000).required().messages({ "string.empty": "The message can't be empty." }),
  button: Joi.string().trim().min(1).max(40).required().messages({ "string.empty": "The button text can't be empty." }),
});

const eventFor = (key) => {
  const event = EVENTS.find((e) => e.key === key);
  if (!event) throw new AppError("Unknown notification.", 404);
  return event;
};

// Unknown {{names}} would reach customers as-is: refuse them on save.
const checkPlaceholders = (event, template, fields = ["subject", "heading", "message", "button"]) => {
  for (const field of fields) {
    for (const [, name] of String(template[field]).matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)) {
      if (!event.placeholders.includes(name)) {
        throw new AppError(`{{${name}}} can't be used in "${event.name}". You can use: ${event.placeholders.map((p) => `{{${p}}}`).join(", ")}.`, 400);
      }
    }
  }
};

/** A template as it's used: saved wording over the defaults. */
const getTemplate = async (key) => {
  const event = eventFor(key);
  const saved = (await read()).templates[key] || {};
  const template = { enabled: saved.enabled ?? true, ...event.defaults, ...saved, customized: Boolean(saved.subject) };
  if (event.required) template.enabled = true;
  return template;
};

const getTemplates = async () =>
  Promise.all(EVENTS.map(async (event) => ({
    key: event.key, name: event.name, when: event.when, placeholders: event.placeholders, required: Boolean(event.required),
    defaults: event.defaults, ...(await getTemplate(event.key)),
  })));

const validateTemplate = (key, input) => {
  const event = eventFor(key);
  const { value, error } = templateSchema.validate(input ?? {}, { abortEarly: true, stripUnknown: true });
  if (error) throw new AppError(error.details[0].message.replace(/"/g, ""), 400);
  checkPlaceholders(event, value);
  return value;
};

const saveTemplate = async (key, input) => {
  const value = validateTemplate(key, input);
  if (eventFor(key).required && value.enabled === false) {
    throw new AppError("The password reset email can't be switched off: customers couldn't get back into their accounts.", 400);
  }
  await update((settings) => {
    settings.templates[key] = { ...value, updatedAt: new Date().toISOString() };
  });
  return getTemplate(key);
};

const resetTemplate = async (key) => {
  eventFor(key);
  await update((settings) => {
    if (settings.templates[key]?.enabled === false) settings.templates[key] = { enabled: false };
    else delete settings.templates[key];
  });
  return getTemplate(key);
};

// For the Clear Cache page: the file is read again when it's next needed.
const isInMemory = () => Boolean(cache);
const forget = () => { cache = null; };

module.exports = {
  isInMemory,
  forget,
  EVENTS, EVENT_KEYS, SETTINGS_FILE,
  getProvider, getProviderForAdmin, saveProvider,
  getTemplate, getTemplates, saveTemplate, resetTemplate, validateTemplate,
  getChannels, saveChannels, onChange,
  store: { read, update, encrypt, decrypt, checkPlaceholders },
};

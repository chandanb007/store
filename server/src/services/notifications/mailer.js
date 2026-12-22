const fs = require("fs/promises");
const path = require("path");
const nodemailer = require("nodemailer");
const settings = require("./notificationSettings.js");
const { enqueue } = require("./deliveryQueue.js");

/*
 * Sends store emails in the background, so a slow or broken mail server never
 * slows down or fails a sign-up or an order.
 *
 * The provider is set on the admin Notifications page (or in .env). In
 * "outbox" mode nothing is sent: each email is saved to data/outbox as an
 * .eml file plus an .html preview. Addresses on reserved test domains (the
 * demo customers' @example.com) are never sent, only saved.
 */
const OUTBOX_DIR = process.env.MAIL_OUTBOX_DIR || path.join(__dirname, "../../../data/outbox");
const TEST_DOMAINS = /@([^@]+\.)?(example\.(com|org|net)|[^@]+\.(test|invalid|localhost|example))$/i;

// ---------- transports ----------
let transport = null;
let transportFor = "";
settings.onChange(() => {
  transport?.close?.();
  transport = null;
  transportFor = "";
});
const smtpTransport = (provider) => {
  const config = {
    host: provider.host,
    port: provider.port,
    secure: provider.secure ?? provider.port === 465,
    auth: provider.user ? { user: provider.user, pass: provider.pass } : undefined,
    connectionTimeout: 15000,
    greetingTimeout: 10000,
    socketTimeout: 30000,
  };
  const id = JSON.stringify(config);
  if (!transport || transportFor !== id) {
    transport?.close?.();
    transport = nodemailer.createTransport({ ...config, pool: true, maxConnections: 2 });
    transportFor = id;
  }
  return transport;
};
const fileTransport = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "unix" });

const quoteName = (name) => `"${String(name).replace(/["\\\r\n]/g, "")}"`;
const sender = (provider) => {
  const address = provider.fromEmail || "no-reply@localhost";
  return provider.fromName ? `${quoteName(provider.fromName)} <${address}>` : address;
};

const safeName = (text) => String(text).replace(/[^a-z0-9-]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 60);

const saveToOutbox = async (message, kind) => {
  await fs.mkdir(OUTBOX_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const base = path.join(OUTBOX_DIR, `${stamp}_${safeName(kind)}_${safeName(message.to)}`);
  const { message: eml } = await fileTransport.sendMail(message);
  await fs.writeFile(`${base}.eml`, eml);
  await fs.writeFile(`${base}.html`, message.html);
  return path.basename(base);
};

/** Sends (or saves) one finished message. Returns what happened. */
const deliver = async (message, kind) => {
  const provider = await settings.getProvider();
  const redirected = provider.redirectTo && !TEST_DOMAINS.test(message.to);
  const final = {
    from: sender(provider),
    replyTo: provider.replyTo || undefined,
    ...message,
    ...(redirected ? { to: provider.redirectTo, subject: `[for ${message.to}] ${message.subject}` } : {}),
  };
  if (provider.mode !== "smtp" || !provider.host || TEST_DOMAINS.test(final.to)) {
    const reason = provider.mode !== "smtp" || !provider.host ? "outbox mode" : "test address";
    const file = await saveToOutbox(final, kind);
    console.log(`[mail] ${kind} to ${final.to} saved to outbox (${reason})`);
    return { status: "saved", to: final.to, detail: `Saved to outbox (${reason}): ${file}` };
  }
  if (provider.passUnreadable) {
    throw new Error("The saved SMTP password can't be read any more. Enter it again on the Notifications page.");
  }
  const info = await smtpTransport(provider).sendMail(final);
  console.log(`[mail] ${kind} sent to ${final.to}`);
  return { status: "sent", to: final.to, detail: redirected ? `Redirected from ${message.to}` : info.response?.slice(0, 120) };
};

/**
 * Queues an email. build() runs in the background and returns
 * { to, subject, html, text, attachments }, or null when there's nothing to send.
 * Emails with the same key (e.g. "order:ORD00000012") are sent in turn.
 */
const queueMail = (kind, build, { key } = {}) => enqueue({ channel: "email", kind, build, deliver, key });

/** Checks the connection and login of a provider without sending anything. */
const verifyProvider = async (provider) => {
  const probe = nodemailer.createTransport({
    host: provider.host, port: provider.port, secure: provider.secure ?? provider.port === 465,
    auth: provider.user ? { user: provider.user, pass: provider.pass } : undefined,
    connectionTimeout: 15000, greetingTimeout: 10000, socketTimeout: 15000,
  });
  try {
    await probe.verify();
  } finally {
    probe.close();
  }
};

module.exports = { queueMail, deliver, verifyProvider, OUTBOX_DIR, TEST_DOMAINS };

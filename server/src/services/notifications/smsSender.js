const fs = require("fs/promises");
const path = require("path");
const { enqueue } = require("./deliveryQueue.js");
const { OUTBOX_DIR } = require("./mailer.js");
const { getSmsProvider } = require("./smsSettings.js");

/*
 * Sends SMS through the provider chosen on the admin Notifications page.
 * In "outbox" mode nothing is sent: each SMS is saved to data/outbox as a
 * .txt file. SMS to demo customers are always saved, never sent.
 */
const TIMEOUT_MS = 15 * 1000;

// unsure: the provider may have sent it, but didn't say so.
const fail = (message, { retry = false, unsure = false } = {}) => Object.assign(new Error(message), { noRetry: !retry, unsure });

// SMS_API_BASE_URL points every provider at a local stand-in, for testing.
const endpoint = (url) => {
  const base = process.env.SMS_API_BASE_URL;
  if (!base) return url;
  const { pathname, search } = new URL(url);
  return base.replace(/\/+$/, "") + pathname + search;
};

const request = async (url, options) => {
  let response;
  try {
    response = await fetch(endpoint(url), { ...options, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    const code = error.cause?.code;
    // Only when the provider was never reached: after a timeout the SMS may
    // have gone out, and trying again could send (and charge for) it twice.
    const neverReached = ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"].includes(code);
    throw fail(neverReached ? `Couldn't reach the SMS provider (${code}).` : "The SMS provider didn't answer properly, so it isn't known whether the SMS was sent.", { retry: neverReached, unsure: !neverReached });
  }
  const text = await response.text().catch(() => "");
  let body = {};
  try {
    body = JSON.parse(text) ?? {};
  } catch { /* not JSON: judged by its status */ }
  return { ok: response.ok, status: response.status, body };
};
const rejected = (name, { status, body }) => {
  const reason = [body.message].flat().filter((m) => typeof m === "string").join(" ").slice(0, 300);
  return fail(`${name} refused it: ${reason || `error ${status}`}`, { retry: status === 429 || status === 503 });
};
const twilioAuth = (p) => `Basic ${Buffer.from(`${p.accountSid}:${p.secret}`).toString("base64")}`;

const PROVIDERS = {
  fast2sms: {
    label: "Fast2SMS",
    async send(p, { to, text, templateId }) {
      if (!to.startsWith("+91")) throw fail("Fast2SMS only sends to Indian numbers.");
      const query = new URLSearchParams({ route: "dlt_manual", sender_id: p.senderId, message: text, numbers: to.slice(3) });
      if (templateId) query.set("template_id", templateId);
      if (p.entityId) query.set("entity_id", p.entityId);
      const result = await request(`https://www.fast2sms.com/dev/bulkV2?${query}`, { headers: { Authorization: p.secret } });
      if (!result.ok || String(result.body.return) !== "true") throw rejected("Fast2SMS", result);
      return `Fast2SMS request ${result.body.request_id ?? ""}`.trim();
    },
    async check(p) {
      const result = await request("https://www.fast2sms.com/dev/wallet", { method: "POST", headers: { Authorization: p.secret } });
      if (!result.ok || String(result.body.return) !== "true") throw rejected("Fast2SMS", result);
      return `Connected to Fast2SMS. Wallet balance: Rs.${result.body.wallet}.`;
    },
  },
  msg91: {
    label: "MSG91",
    // MSG91 keeps the wording: it gets a template ID and the values to fill in.
    async send(p, { to, templateId, variables }) {
      if (!templateId) throw fail("Add this message's MSG91 template ID on the SMS templates tab.");
      const result = await request("https://control.msg91.com/api/v5/flow", {
        method: "POST",
        headers: { authkey: p.secret, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ template_id: templateId, recipients: [{ mobiles: to.slice(1), ...variables }] }),
      });
      if (!result.ok || result.body.type !== "success") throw rejected("MSG91", result);
      return `MSG91 request ${result.body.message ?? ""}`.trim();
    },
  },
  twilio: {
    label: "Twilio",
    async send(p, { to, text }) {
      const form = new URLSearchParams({ To: to, Body: text });
      form.set(/^MG[0-9a-f]{32}$/i.test(p.from) ? "MessagingServiceSid" : "From", p.from);
      const result = await request(`https://api.twilio.com/2010-04-01/Accounts/${p.accountSid}/Messages.json`, {
        method: "POST", headers: { Authorization: twilioAuth(p) }, body: form,
      });
      if (!result.ok || !result.body.sid) throw rejected("Twilio", result);
      return `Twilio message ${result.body.sid} (${result.body.status})`;
    },
    async check(p) {
      const result = await request(`https://api.twilio.com/2010-04-01/Accounts/${p.accountSid}.json`, { headers: { Authorization: twilioAuth(p) } });
      if (!result.ok) throw rejected("Twilio", result);
      return `Connected to Twilio. The account is ${result.body.status ?? "reachable"}.`;
    },
  },
};

const saveToOutbox = async ({ to, text, templateId }, kind) => {
  await fs.mkdir(OUTBOX_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = `${stamp}_sms_${kind.replace(/[^a-z0-9-]+/gi, "-")}_${to.replace(/\D/g, "")}.txt`;
  await fs.writeFile(path.join(OUTBOX_DIR, file), `To: ${to}\n${templateId ? `Template ID: ${templateId}\n` : ""}\n${text}\n`);
  return file;
};

/** Sends (or saves) one SMS: { to, text, templateId, variables, demo }. */
const deliverSms = async (message, kind) => {
  const provider = await getSmsProvider();
  if (provider.name === "outbox" || message.demo) {
    const reason = message.demo ? "demo customer" : "outbox mode";
    const file = await saveToOutbox(message, kind);
    return { status: "saved", to: message.to, detail: `Saved to outbox (${reason}): ${file}` };
  }
  if (provider.secretUnreadable || !provider.secret) {
    throw fail("The saved API key can't be read any more. Enter it again on the SMS provider tab.");
  }
  const to = provider.redirectTo || message.to;
  const detail = await PROVIDERS[provider.name].send(provider, { ...message, to });
  return { status: "sent", to, detail: to === message.to ? detail : `Redirected from ${message.to}. ${detail}` };
};

/** Checks the login of a provider without sending anything. */
const checkSmsProvider = async (provider) => {
  if (provider.name === "outbox") return "Outbox mode: SMS are saved to server/data/outbox, nothing is sent.";
  if (!provider.secret) throw fail("Enter the API key first.");
  const { check, label } = PROVIDERS[provider.name];
  if (!check) return `${label} has no check that doesn't send an SMS. Save, then send a test from the SMS templates tab.`;
  return check(provider);
};

const queueSms = (kind, build, { key } = {}) => enqueue({ channel: "sms", kind, build, deliver: deliverSms, key });

module.exports = { queueSms, deliverSms, checkSmsProvider };

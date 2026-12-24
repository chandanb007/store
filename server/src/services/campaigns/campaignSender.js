const prisma = require("../../config/prisma.js");
const { getChannels, getProvider } = require("../notifications/notificationSettings.js");
const { getSmsProvider } = require("../notifications/smsSettings.js");
const { deliver, TEST_DOMAINS } = require("../notifications/mailer.js");
const { deliverSms } = require("../notifications/smsSender.js");
const { composeFor } = require("./content.js");

/*
 * Sends campaigns one message at a time in the background, one campaign per
 * channel. Every step is saved, so a restart carries on where it stopped and
 * nobody gets the same campaign twice.
 */

const perMinute = (name, fallback) => Math.min(Math.max(Number(process.env[name]) || fallback, 1), 6000);
const RATE = { EMAIL: () => perMinute("BULK_EMAILS_PER_MINUTE", 60), SMS: () => perMinute("BULK_SMS_PER_MINUTE", 60) };
const FAILURES_BEFORE_PAUSE = 5;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Indian rules allow promotional SMS only between 10 am and 9 pm.
const smsHoursNow = () => {
  const [from, to] = (/^\d{1,2}-\d{1,2}$/.test(process.env.BULK_SMS_HOURS || "") ? process.env.BULK_SMS_HOURS : "10-21").split("-").map(Number);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  return hour >= from && hour < to;
};

/** Why this channel can't send bulk messages right now, or null when it can. */
const blockedReason = async (channel, campaign) => {
  const on = await getChannels();
  if (channel === "EMAIL") {
    if (!on.email) return "Email notifications are switched off.";
    const p = await getProvider();
    if (p.mode !== "smtp") return null;
    if (p.passUnreadable) return "The saved email password can't be read any more. Enter it again on the Notifications page.";
    if (p.redirectTo) return `A test inbox is set, so every email would go to ${p.redirectTo}. Clear it on the Notifications page first.`;
    return null;
  }
  if (!on.sms) return "SMS notifications are switched off.";
  const p = await getSmsProvider();
  if (p.name === "outbox") return null;
  if (!p.secret) return "The SMS provider's API key is missing or can't be read. Enter it again on the Notifications page.";
  if (p.redirectTo) return `A test phone is set, so every SMS would go to ${p.redirectTo}. Clear it on the Notifications page first.`;
  if (p.name === "msg91" && campaign && !campaign.templateId) return "MSG91 needs a template ID for this message.";
  if (!smsHoursNow()) return "Bulk SMS can only be sent between 10 am and 9 pm (Indian rules for promotional messages).";
  return null;
};

const pause = (id, reason) =>
  prisma.campaign.updateMany({ where: { id, status: "SENDING" }, data: { status: "PAUSED", pauseReason: String(reason).slice(0, 500) } });
const mark = (id, status, detail = null, to) =>
  prisma.campaignRecipient.update({ where: { id }, data: { status, detail: detail && String(detail).slice(0, 500), ...(to ? { to } : {}) } });

// What a delivery error means for this recipient.
//   later:  it never left, and the next one would fail too: pause, keep queued
//   failed: refused for certain
//   unsure: it may have gone out
const judge = (channel, error) => {
  if (channel === "SMS") return error.unsure ? "unsure" : error.noRetry ? "failed" : "later";
  // Only when it's certain that the message was never handed over. A lost
  // connection looks much the same, but may come after the server took it.
  const neverConnected = error.syscall === "connect" || error.syscall === "getaddrinfo" || ["EDNS", "ETLS"].includes(error.code) ||
    /^(Connection timeout|Greeting never received)/.test(error.message);
  if (neverConnected || error.code === "EAUTH") return "later";
  if ([421, 454].includes(error.responseCode)) return "later"; // "slow down" or temporary login trouble
  return error.responseCode || error.code === "EENVELOPE" ? "failed" : "unsure";
};

const failuresInARow = new Map(); // campaign id → count

const sendOne = async (campaign, recipient) => {
  // Claimed first: whatever happens next, it isn't picked up a second time.
  const claimed = await prisma.campaignRecipient.updateMany({ where: { id: recipient.id, status: "QUEUED" }, data: { status: "SENDING" } });
  if (!claimed.count) return false;
  const { user } = recipient;
  // Things may have changed since the campaign started.
  if (!user.isEnabled) return void (await mark(recipient.id, "SKIPPED", "The account was blocked"));
  if (user.marketingOptOuts.some((o) => o.channel === campaign.channel)) return void (await mark(recipient.id, "SKIPPED", "Unsubscribed"));

  try {
    const message = await composeFor(campaign.channel, campaign, user);
    const kind = `campaign-${campaign.id}`;
    const result = campaign.channel === "EMAIL"
      ? await deliver({ to: recipient.to, ...message }, kind)
      : await deliverSms({ to: recipient.to, demo: TEST_DOMAINS.test(user.email), ...message }, kind);
    await mark(recipient.id, result.status === "sent" ? "SENT" : "SAVED", result.detail);
    if (result.status === "sent") failuresInARow.delete(campaign.id);
    return result.status === "sent";
  } catch (error) {
    const verdict = judge(campaign.channel, error);
    if (verdict === "later") {
      await mark(recipient.id, "QUEUED");
      await pause(campaign.id, error.message);
      // Stopped for good meanwhile: then nobody is waiting any more.
      await prisma.campaignRecipient.updateMany({
        where: { id: recipient.id, status: "QUEUED", campaign: { status: "CANCELLED" } },
        data: { status: "SKIPPED", detail: "The campaign was stopped" },
      });
      return false;
    }
    await mark(recipient.id, verdict === "unsure" ? "UNSURE" : "FAILED", error.message);
    const count = (failuresInARow.get(campaign.id) ?? 0) + 1;
    failuresInARow.set(campaign.id, count);
    if (count >= FAILURES_BEFORE_PAUSE) {
      failuresInARow.delete(campaign.id);
      await pause(campaign.id, `${count} messages in a row failed. The last one: ${error.message}`);
    }
    return true;
  }
};

const run = async (channel) => {
  for (;;) {
    const campaign = await prisma.campaign.findFirst({ where: { channel, status: "SENDING" }, orderBy: [{ startedAt: "asc" }, { id: "asc" }] });
    if (!campaign) return;
    const reason = await blockedReason(channel, campaign);
    if (reason) {
      await pause(campaign.id, reason);
      continue;
    }
    const recipient = await prisma.campaignRecipient.findFirst({
      where: { campaignId: campaign.id, status: "QUEUED" },
      orderBy: { id: "asc" },
      include: { user: { select: { id: true, email: true, firstName: true, isEnabled: true, marketingOptOuts: { select: { channel: true } } } } },
    });
    if (!recipient) {
      await prisma.campaign.updateMany({ where: { id: campaign.id, status: "SENDING" }, data: { status: "COMPLETED", finishedAt: new Date() } });
      failuresInARow.delete(campaign.id);
      continue;
    }
    const startedAt = Date.now();
    const usedProvider = await sendOne(campaign, recipient);
    // Stay under the provider's speed limit. Messages saved to the outbox needn't wait.
    if (usedProvider) await sleep(Math.max(0, 60000 / RATE[channel]() - (Date.now() - startedAt)));
  }
};

const running = { EMAIL: false, SMS: false };
const again = { EMAIL: false, SMS: false };
/** Starts sending if it isn't already. Returns at once. */
const wake = async (channel) => {
  again[channel] = true;
  if (running[channel]) return;
  running[channel] = true;
  while (again[channel]) {
    again[channel] = false;
    try {
      await run(channel);
    } catch (error) {
      // The database was busy or away: look again shortly.
      console.error(`[campaigns] ${channel} stopped: ${error.message}`);
      await sleep(5000);
      again[channel] = true;
    }
  }
  running[channel] = false;
};

/** At server start: carry on with campaigns that were being sent. */
const resumeCampaigns = async () => {
  if (!prisma.campaign) return; // the database update hasn't been applied yet
  try {
    // It isn't known whether these went out, so they aren't sent again.
    await prisma.campaignRecipient.updateMany({
      where: { status: "SENDING" },
      data: { status: "UNSURE", detail: "The server stopped while this was being sent." },
    });
  } catch (error) {
    if (error.code !== "P2021") console.error(`[campaigns] not resumed: ${error.message}`);
    return;
  }
  wake("EMAIL");
  wake("SMS");
};

module.exports = { wake, resumeCampaigns, blockedReason, RATE };

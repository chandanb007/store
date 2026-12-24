const prisma = require("../../config/prisma.js");
const AppError = require("../../utils/appError.js");
const { getProvider } = require("../notifications/notificationSettings.js");
const { getSmsProvider } = require("../notifications/smsSettings.js");
const { normalizePhone } = require("../notifications/phone.js");
const { deliver } = require("../notifications/mailer.js");
const { deliverSms } = require("../notifications/smsSender.js");
const { checkAudience, resolveAudience } = require("./audience.js");
const { PLACEHOLDERS, SAMPLE, checkChannel, checkContent, composeFor } = require("./content.js");
const { pageNumber } = require("../../helpers/queryNumbers.js");
const { wake, blockedReason, RATE } = require("./campaignSender.js");

const PAGE_SIZE = 20;
const RECIPIENT_STATUSES = ["QUEUED", "SENDING", "SENT", "SAVED", "FAILED", "UNSURE", "SKIPPED"];

const countsFor = async (ids) => {
  const rows = ids.length
    ? await prisma.campaignRecipient.groupBy({ by: ["campaignId", "status"], where: { campaignId: { in: ids } }, _count: { _all: true } })
    : [];
  const counts = new Map(ids.map((id) => [id, Object.fromEntries(RECIPIENT_STATUSES.map((s) => [s, 0]))]));
  for (const row of rows) counts.get(row.campaignId)[row.status] = row._count._all;
  return counts;
};
const present = (campaign, counts) => ({ ...campaign, audience: JSON.parse(campaign.audience), counts });
const find = async (id) => {
  const campaign = await prisma.campaign.findUnique({ where: { id: Number(id) } });
  if (!campaign) throw new AppError("This campaign no longer exists.", 404);
  return campaign;
};
const get = async (id) => {
  const campaign = await find(id);
  return present(campaign, (await countsFor([campaign.id])).get(campaign.id));
};

/** How each channel is set up, for the campaign form. */
const channelInfo = async () => {
  const [email, sms] = [await getProvider(), await getSmsProvider()];
  return {
    EMAIL: { provider: email.mode === "smtp" ? email.host : "outbox", blocked: await blockedReason("EMAIL"), perMinute: RATE.EMAIL(), placeholders: PLACEHOLDERS.EMAIL },
    SMS: { provider: sms.name, blocked: await blockedReason("SMS"), perMinute: RATE.SMS(), placeholders: PLACEHOLDERS.SMS },
  };
};

const list = async (query = {}) => {
  const current = pageNumber(query.page);
  const [total, campaigns, channels] = await Promise.all([
    prisma.campaign.count(),
    prisma.campaign.findMany({ orderBy: { id: "desc" }, skip: (current - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    channelInfo(),
  ]);
  const counts = await countsFor(campaigns.map((c) => c.id));
  return { campaigns: campaigns.map((c) => present(c, counts.get(c.id))), channels, page: current, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)), total };
};

const recipients = async (id, query = {}) => {
  const campaign = await find(id);
  const current = pageNumber(query.page);
  const where = { campaignId: campaign.id, ...(RECIPIENT_STATUSES.includes(query.status) ? { status: query.status } : {}) };
  const [total, rows] = await Promise.all([
    prisma.campaignRecipient.count({ where }),
    prisma.campaignRecipient.findMany({
      where, orderBy: { id: "asc" }, skip: (current - 1) * PAGE_SIZE, take: PAGE_SIZE,
      select: { id: true, userId: true, to: true, status: true, detail: true, updatedAt: true, user: { select: { firstName: true, lastName: true } } },
    }),
  ]);
  return { recipients: rows, page: current, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)), total };
};

const checked = (input = {}) => {
  const channel = checkChannel(input.channel);
  const name = String(input.name ?? "").trim().slice(0, 100);
  if (!name) throw new AppError("Give the campaign a name. Only admins see it.", 400);
  return { channel, name, audience: JSON.stringify(checkAudience(input.audience)), ...checkContent(channel, input) };
};
const create = async (input, adminId) => {
  const data = checked(input);
  const admin = await prisma.user.findUnique({ where: { id: Number(adminId) }, select: { firstName: true, lastName: true } });
  const campaign = await prisma.campaign.create({ data: { ...data, createdBy: [admin?.firstName, admin?.lastName].filter(Boolean).join(" ") } });
  return get(campaign.id);
};
const update = async (id, input) => {
  const { count } = await prisma.campaign.updateMany({ where: { id: Number(id), status: "DRAFT" }, data: checked(input) });
  if (!count) {
    await find(id);
    throw new AppError("This campaign was already sent, so it can't be changed. Copy it instead.", 409);
  }
  return get(id);
};
const remove = async (id) => {
  const { count } = await prisma.campaign.deleteMany({ where: { id: Number(id), status: "DRAFT" } });
  if (!count) {
    await find(id);
    throw new AppError("Only drafts can be deleted. Sent campaigns stay as a record.", 409);
  }
};

const audience = async ({ channel, audience: rule } = {}) => (await resolveAudience(checkChannel(channel), rule)).counts;

const preview = async (input = {}) => {
  const copy = checkContent(input.channel, input);
  const message = await composeFor(input.channel, copy, SAMPLE);
  return input.channel === "EMAIL" ? { subject: message.subject, html: message.html } : { text: message.text };
};

/** Sends the (unsaved) message once, to the admin. */
const sendTest = async (input = {}) => {
  const copy = checkContent(input.channel, input);
  const message = await composeFor(input.channel, copy, SAMPLE);
  const to = String(input.to ?? "").trim();
  try {
    if (input.channel === "SMS") {
      const phone = normalizePhone(to);
      if (!phone) throw new AppError("Enter the mobile number to send the test to.", 400);
      return await deliverSms({ to: phone, ...message }, "campaign-test");
    }
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to) || to.length > 254) throw new AppError("Enter the email address to send the test to.", 400);
    return await deliver({ to, ...message, subject: `[Test] ${message.subject}` }, "campaign-test");
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(`The test couldn't be sent: ${error.message}`, 422);
  }
};

/**
 * Starts sending. `expected` is the number of recipients the admin agreed to:
 * if it changed meanwhile, nothing is sent and they're asked again.
 */
const send = async (id, expected) => {
  const campaign = await find(id);
  const reason = await blockedReason(campaign.channel, campaign);
  if (reason) throw new AppError(reason, 409);
  await prisma.$transaction(async (tx) => {
    // Claims the draft, so a double click or a second admin can't start it twice.
    const { count } = await tx.campaign.updateMany({ where: { id: campaign.id, status: "DRAFT", updatedAt: campaign.updatedAt }, data: { status: "SENDING", startedAt: new Date() } });
    if (!count) throw new AppError("This campaign was just changed or already sent. Reload the page.", 409);
    const { recipients: people } = await resolveAudience(campaign.channel, JSON.parse(campaign.audience), tx);
    if (!people.length) throw new AppError("Nobody matches this audience, so there's nothing to send.", 400);
    if (Number(expected) !== people.length) {
      throw new AppError(`The audience changed: it's now ${people.length} customer${people.length === 1 ? "" : "s"}. Check it and send again.`, 409);
    }
    for (let i = 0; i < people.length; i += 500) {
      await tx.campaignRecipient.createMany({ data: people.slice(i, i + 500).map((p) => ({ ...p, campaignId: campaign.id })) });
    }
    await tx.campaign.update({ where: { id: campaign.id }, data: { total: people.length } });
  }, { timeout: 60000, maxWait: 10000 });
  wake(campaign.channel);
  return get(id);
};

const move = async (id, from, data, message) => {
  const { count } = await prisma.campaign.updateMany({ where: { id: Number(id), status: { in: from } }, data });
  if (!count) {
    await find(id);
    throw new AppError(message, 409);
  }
};
const pause = async (id) => {
  await move(id, ["SENDING"], { status: "PAUSED", pauseReason: "Paused by an admin." }, "This campaign isn't being sent right now.");
  return get(id);
};
const resume = async (id) => {
  const campaign = await find(id);
  const reason = await blockedReason(campaign.channel, campaign);
  if (reason) throw new AppError(reason, 409);
  await move(id, ["PAUSED"], { status: "SENDING", pauseReason: null }, "This campaign isn't paused.");
  wake(campaign.channel);
  return get(id);
};
/** Ends it for good: whoever hasn't been sent to yet won't be. */
const cancel = async (id) => {
  await move(id, ["SENDING", "PAUSED"], { status: "CANCELLED", pauseReason: null, finishedAt: new Date() }, "This campaign has already finished.");
  await prisma.campaignRecipient.updateMany({ where: { campaignId: Number(id), status: "QUEUED" }, data: { status: "SKIPPED", detail: "The campaign was stopped" } });
  return get(id);
};
/** Tries the refused ones again. "Unsure" ones aren't: they may have arrived. */
const retryFailed = async (id) => {
  const campaign = await find(id);
  const reason = await blockedReason(campaign.channel, campaign);
  if (reason) throw new AppError(reason, 409);
  await prisma.$transaction(async (tx) => {
    const { count: open } = await tx.campaign.updateMany({ where: { id: campaign.id, status: { in: ["PAUSED", "COMPLETED"] } }, data: { status: "SENDING", pauseReason: null, finishedAt: null } });
    if (!open) throw new AppError("Wait until the campaign has finished or is paused.", 409);
    const { count } = await tx.campaignRecipient.updateMany({ where: { campaignId: campaign.id, status: "FAILED" }, data: { status: "QUEUED", detail: null } });
    if (!count) throw new AppError("There are no failed messages to try again.", 409);
  });
  wake(campaign.channel);
  return get(id);
};

module.exports = { list, get, recipients, create, update, remove, audience, preview, sendTest, send, pause, resume, cancel, retryFailed };

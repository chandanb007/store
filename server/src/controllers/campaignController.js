const { success } = require("../helpers/apiResponse");
const prisma = require("../config/prisma.js");
const campaigns = require("../services/campaigns/campaignService.js");
const marketing = require("../services/campaigns/unsubscribe.js");

const NOT_READY = "Bulk messages need a database update first. In the server folder, run: npx prisma migrate deploy, then npx prisma generate, and restart the server.";
const handle = (fn) => async (req, res, next) => {
  if (!prisma.campaign) return res.status(503).json({ success: false, message: NOT_READY });
  try {
    await fn(req, res);
  } catch (error) {
    if (error.code === "P2021") return res.status(503).json({ success: false, message: NOT_READY });
    next(error);
  }
};

module.exports = {
  list: handle(async (req, res) => success(res, null, await campaigns.list(req.query))),
  get: handle(async (req, res) => success(res, null, await campaigns.get(req.params.id))),
  recipients: handle(async (req, res) => success(res, null, await campaigns.recipients(req.params.id, req.query))),
  create: handle(async (req, res) => success(res, "Draft saved.", await campaigns.create(req.body, req.user.userId), 201)),
  update: handle(async (req, res) => success(res, "Draft saved.", await campaigns.update(req.params.id, req.body))),
  remove: handle(async (req, res) => success(res, "Draft deleted.", await campaigns.remove(req.params.id))),
  audience: handle(async (req, res) => success(res, null, await campaigns.audience(req.body))),
  preview: handle(async (req, res) => success(res, null, await campaigns.preview(req.body))),
  sendTest: handle(async (req, res) => {
    const result = await campaigns.sendTest(req.body);
    success(res, result.status === "sent" ? `Test sent to ${result.to}.` : result.detail, result);
  }),
  send: handle(async (req, res) => success(res, "Sending has started.", await campaigns.send(req.params.id, req.body?.expected))),
  pause: handle(async (req, res) => success(res, "Campaign paused.", await campaigns.pause(req.params.id))),
  resume: handle(async (req, res) => success(res, "Sending again.", await campaigns.resume(req.params.id))),
  cancel: handle(async (req, res) => success(res, "Campaign stopped.", await campaigns.cancel(req.params.id))),
  retryFailed: handle(async (req, res) => success(res, "Trying the failed messages again.", await campaigns.retryFailed(req.params.id))),

  unsubscribe: handle(async (req, res) => success(res, null, await marketing.unsubscribe(req.body?.token ?? req.query.token))),
  getPreferences: handle(async (req, res) => success(res, null, await marketing.getPreferences(req.user.userId))),
  savePreferences: handle(async (req, res) => success(res, "Your choice has been saved.", await marketing.savePreferences(req.user.userId, req.body))),
};

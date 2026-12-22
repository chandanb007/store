const { success } = require("../helpers/apiResponse");
const AppError = require("../utils/appError");
const notifications = require("../services/notifications/notificationService.js");
const settings = require("../services/notifications/notificationSettings.js");
const sms = require("../services/notifications/smsService.js");
const smsSettings = require("../services/notifications/smsSettings.js");

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};

const isEmail = (value) => typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) && value.length <= 254;

module.exports = {
  overview: handle(async (req, res) => success(res, null, await notifications.overview())),
  saveChannels: handle(async (req, res) =>
    success(res, "Saved.", await settings.saveChannels(req.body))),
  saveSmsProvider: handle(async (req, res) =>
    success(res, "SMS provider saved.", await smsSettings.saveSmsProvider(req.body))),
  testSmsProvider: handle(async (req, res) =>
    success(res, null, await sms.testProvider(req.body && Object.keys(req.body).length ? req.body : null))),
  saveSmsTemplate: handle(async (req, res) =>
    success(res, "SMS saved.", await smsSettings.saveSmsTemplate(req.params.event, req.body))),
  resetSmsTemplate: handle(async (req, res) =>
    success(res, "SMS reset to the default wording.", await smsSettings.resetSmsTemplate(req.params.event))),
  sendTestSms: handle(async (req, res) => {
    const result = await sms.sendTest(req.params.event, req.body?.to);
    success(res, result.status === "sent" ? `Test SMS sent to ${result.to}.` : result.detail, result);
  }),
  saveProvider: handle(async (req, res) =>
    success(res, "Email provider saved.", await settings.saveProvider(req.body))),
  testConnection: handle(async (req, res) =>
    success(res, null, await notifications.testConnection(req.body && Object.keys(req.body).length ? req.body : null))),
  saveTemplate: handle(async (req, res) =>
    success(res, "Template saved.", await settings.saveTemplate(req.params.event, req.body))),
  resetTemplate: handle(async (req, res) =>
    success(res, "Template reset to the default wording.", await settings.resetTemplate(req.params.event))),
  preview: handle(async (req, res) => {
    const email = await notifications.preview(req.params.event, req.body?.template);
    success(res, null, { subject: email.subject, html: email.html });
  }),
  sendTest: handle(async (req, res) => {
    if (!isEmail(req.body?.to)) throw new AppError("Enter the email address to send the test to.", 400);
    const result = await notifications.sendTest(req.params.event, req.body.to.trim());
    success(res, result.status === "sent" ? `Test email sent to ${result.to}.` : result.detail, result);
  }),
};

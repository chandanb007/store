const { success } = require("../helpers/apiResponse.js");
const AppError = require("../utils/appError.js");
const returns = require("../services/returnService.js");
const { getCreditNote } = require("../services/invoiceService.js");

const handle = (run) => async (req, res, next) => {
  try {
    await run(req, res);
  } catch (error) {
    next(error);
  }
};
// The form arrives with photos, so its fields are JSON text in `data`.
const formData = (req) => {
  try {
    const data = JSON.parse(req.body?.data);
    if (data && typeof data === "object") return data;
  } catch { /* reported below */ }
  throw new AppError("The request couldn't be read. Please try again.", 400);
};

module.exports = {
  create: handle(async (req, res) => success(res, "We've got your return request.", await returns.createReturn(req.params.id, req.user.userId, formData(req), req.files), 201)),
  cancel: handle(async (req, res) => success(res, "The return has been cancelled.", await returns.cancelReturn(req.params.id, req.user.userId))),
  photo: handle(async (req, res) => {
    const photo = await returns.getPhoto(req.params.id, req.params.index, req.user);
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "private, no-store");
    res.send(photo);
  }),
  creditNote: handle(async (req, res) => {
    const { pdf, number } = await getCreditNote(req.params.id, req.user);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${number}.pdf"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(Buffer.from(pdf));
  }),
  list: handle(async (req, res) => success(res, null, await returns.listReturns(req.query))),
  count: handle(async (req, res) => success(res, null, { waiting: await returns.countWaiting() })),
  approve: handle(async (req, res) => success(res, "Return approved.", await returns.approve(req.params.id, req.user, req.body))),
  reject: handle(async (req, res) => success(res, "Return rejected.", await returns.reject(req.params.id, req.user, req.body))),
  receive: handle(async (req, res) => success(res, "Marked as received.", await returns.receive(req.params.id, req.user, req.body))),
  refund: handle(async (req, res) => success(res, "Refund recorded.", await returns.refund(req.params.id, req.user, req.body))),
};

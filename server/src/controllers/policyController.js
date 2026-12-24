const { success } = require("../helpers/apiResponse.js");
const policies = require("../services/policies/policyService.js");

const handle = (run) => async (req, res, next) => {
  try {
    await run(req, res);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  listPublished: handle(async (req, res) => success(res, null, await policies.listPublished())),
  getPublished: handle(async (req, res) => success(res, null, await policies.getPublished(req.params.key))),
  overview: handle(async (req, res) => success(res, null, await policies.overview())),
  saveAnswers: handle(async (req, res) => success(res, "Details saved.", await policies.saveAnswers(req.body))),
  saveText: handle(async (req, res) => success(res, req.body?.text === null ? "Back to the standard wording." : "Wording saved.", await policies.saveText(req.params.key, req.body?.text))),
  publish: handle(async (req, res) => success(res, "Published. It's in your store now.", await policies.publish(req.body?.keys))),
  unpublish: handle(async (req, res) => success(res, "Taken down.", await policies.unpublish(req.params.key))),
};

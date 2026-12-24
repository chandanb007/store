const { success } = require("../helpers/apiResponse.js");
const staff = require("../services/staffService.js");

const handle = (run) => async (req, res, next) => {
  try {
    res.setHeader("Cache-Control", "private, no-store"); // invitation links
    await run(req, res);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  list: handle(async (req, res) => success(res, null, await staff.list())),
  add: handle(async (req, res) => success(res, "Staff account added.", await staff.add(req.body), 201)),
  update: handle(async (req, res) => success(res, "Changes saved. They apply straight away.", await staff.update(req.params.id, req.body))),
  setEnabled: handle(async (req, res) => {
    const member = await staff.setEnabled(req.params.id, req.body.isEnabled);
    success(res, member.isEnabled ? "Account switched on." : "Account switched off. They've been signed out.", member);
  }),
  remove: handle(async (req, res) => {
    await staff.remove(req.params.id);
    success(res, "Staff access removed.");
  }),
  invite: handle(async (req, res) => success(res, "New invitation made.", await staff.invite(req.params.id))),
};

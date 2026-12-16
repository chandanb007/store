const { success } = require("../helpers/apiResponse");
const reportService = require("../services/reportService");

const getReport = async (req, res, next) => {
  try {
    return success(res, null, await reportService.getReport(req.params.type, req.query));
  } catch (error) {
    next(error);
  }
};

module.exports = { getReport };

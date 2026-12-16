const { success } = require("../helpers/apiResponse");
const dashboardService = require("../services/dashboardService");

const getOverview = async (req, res, next) => {
  try {
    return success(res, null, await dashboardService.getOverview(req.query));
  } catch (error) {
    next(error);
  }
};

const getGoal = async (req, res, next) => {
  try {
    return success(res, null, await dashboardService.getGoalProgress());
  } catch (error) {
    next(error);
  }
};

const saveGoal = async (req, res, next) => {
  try {
    const goal = await dashboardService.saveGoals(req.body);
    return success(res, goal.target ? "Monthly goal saved." : "Monthly goal removed.", goal);
  } catch (error) {
    next(error);
  }
};

module.exports = { getOverview, getGoal, saveGoal };

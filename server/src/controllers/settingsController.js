const { success } = require("../helpers/apiResponse");
const settingsService = require("../services/settingsService");

const getTheme = async (req, res, next) => {
  try {
    // Short browser cache: changes still show up within a minute.
    res.set("Cache-Control", "public, max-age=60");
    return success(res, null, await settingsService.getTheme());
  } catch (error) {
    next(error);
  }
};

const saveTheme = async (req, res, next) => {
  try {
    return success(res, "Store appearance saved.", await settingsService.saveTheme(req.body));
  } catch (error) {
    next(error);
  }
};

const resetTheme = async (req, res, next) => {
  try {
    return success(res, "Store appearance reset to the defaults.", await settingsService.resetTheme());
  } catch (error) {
    next(error);
  }
};

module.exports = { getTheme, saveTheme, resetTheme };

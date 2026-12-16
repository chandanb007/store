const checkoutService = require("../services/checkoutService");
const { success } = require("../helpers/apiResponse");

const checkout = async (req, res, next) => {
  try {
    const orderNumber = await checkoutService.checkout(req.body, req.user.userId);
    return success(res, "Order placed successfully.", orderNumber, 201);
  } catch (error) {
    next(error);
  }
};

const summary = async (req, res, next) => {
  try {
    return success(res, null, await checkoutService.getCheckoutSummary(req.user.userId));
  } catch (error) {
    next(error);
  }
};

module.exports = { checkout, summary };

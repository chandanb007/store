const { success } = require("../helpers/apiResponse");
const customerService = require("../services/customerService");

const getCustomers = async (req, res, next) => {
  try {
    return success(res, null, await customerService.getCustomers(req.query));
  } catch (error) {
    next(error);
  }
};

const getCustomer = async (req, res, next) => {
  try {
    return success(res, null, await customerService.getCustomer(req.params.id));
  } catch (error) {
    next(error);
  }
};

const setCustomerStatus = async (req, res, next) => {
  try {
    const user = await customerService.setCustomerStatus(
      req.params.id,
      req.body.isEnabled,
      req.user.userId,
    );
    return success(res, user.isEnabled ? "Account unblocked." : "Account blocked.", user);
  } catch (error) {
    next(error);
  }
};

module.exports = { getCustomers, getCustomer, setCustomerStatus };

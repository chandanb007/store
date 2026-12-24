const { success } = require("../helpers/apiResponse");
const customerService = require("../services/customerService");

const getCustomers = async (req, res, next) => {
  try {
    return success(res, null, await customerService.getCustomers(req.query, req.user));
  } catch (error) {
    next(error);
  }
};

const findCustomers = async (req, res, next) => {
  try {
    return success(res, null, await customerService.findCustomers(req.query));
  } catch (error) {
    next(error);
  }
};

const getCustomer = async (req, res, next) => {
  try {
    return success(res, null, await customerService.getCustomer(req.params.id, req.user));
  } catch (error) {
    next(error);
  }
};

const setCustomerStatus = async (req, res, next) => {
  try {
    const user = await customerService.setCustomerStatus(
      req.params.id,
      req.body?.isEnabled,
      req.user,
    );
    return success(res, user.isEnabled ? "Account unblocked." : "Account blocked.", user);
  } catch (error) {
    next(error);
  }
};

const setPhoto = async (req, res) =>
  success(res, "The photo has been saved.", await customerService.setPhoto(req.params.id, req.file, req.user));
const removePhoto = async (req, res) =>
  success(res, "The photo has been removed.", await customerService.removePhoto(req.params.id, req.user));

module.exports = { findCustomers, getCustomers, getCustomer, setCustomerStatus, setPhoto, removePhoto };

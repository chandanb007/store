const { success } = require("../helpers/apiResponse");
const orderService = require("../services/orderService");
const { getInvoice } = require("../services/invoiceService");

const getUserOrders = async (req, res, next) => {
  try {
    const orders = await orderService.getUserOrders(req.user.userId);
    return success(res, null, orders);
  } catch (error) {
    next(error);
  }
};
const getOrderById = async (req, res, next) => {
  try {
    // Customers only get their own orders.
    const order = await orderService.getOrderById(req.params.id, req.user);
    return success(res, null, order);
  } catch (error) {
    next(error);
  }
};
const getOrderByOrderNumber = async (req, res, next) => {
  try {
    const order = await orderService.getOrderByOrderNumber(
      req.params.orderNumber,
      req.user,
    );
    return success(res, null, order);
  } catch (error) {
    next(error);
  }
};
const cancelOrder = async (req, res, next) => {
  try {
    const order = await orderService.cancelOrder(
      req.params.id,
      req.user.userId,
      typeof req.body?.remark === "string" ? req.body.remark.slice(0, 200) : undefined,
    );
    return success(res, null, order);
  } catch (error) {
    next(error);
  }
};
const getOrderInvoice = async (req, res, next) => {
  try {
    const { pdf, invoiceNumber } = await getInvoice(req.params.id, req.user);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${invoiceNumber}.pdf"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(Buffer.from(pdf));
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getUserOrders,
  getOrderById,
  cancelOrder,
  getOrderInvoice,
  getOrderByOrderNumber
};

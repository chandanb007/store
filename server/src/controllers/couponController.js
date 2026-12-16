const couponService = require("../services/couponService");
const { success } = require("../helpers/apiResponse");

const addCoupon = async (req, res) =>
  success(res, "Coupon created successfully.", await couponService.addCoupon(req.body), 201);

const assignCouponToUsers = async (req, res) => {
  await couponService.assignCouponToUsers(req.params.id, req.body.userIds);
  return success(res, "Coupon assigned successfully.", null);
};

const getCouponById = async (req, res) =>
  success(res, null, await couponService.getCouponById(req.params.id));

const getCoupons = async (req, res) =>
  success(res, null, await couponService.getCoupons(req.query));

const updateCoupon = async (req, res) => {
  await couponService.updateCoupon(req.params.id, req.body);
  return success(res, "Coupon updated successfully.", null);
};

const enableOrDisableCoupon = async (req, res) =>
  success(res, "Coupon updated successfully.", await couponService.enableOrDisableCoupon(req.params.id, req.body));

const deleteCoupon = async (req, res) => {
  await couponService.deleteCoupon(req.params.id);
  return success(res, "Coupon deleted.", null);
};

module.exports = {
  addCoupon,
  assignCouponToUsers,
  getCouponById,
  getCoupons,
  updateCoupon,
  enableOrDisableCoupon,
  deleteCoupon,
};

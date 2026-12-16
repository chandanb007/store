const Joi = require("joi");

// Fields an admin may set on a coupon. usedCount, ids and timestamps are
// managed by the server and are rejected if sent.
const fields = {
  code: Joi.string().trim().uppercase().pattern(/^[A-Z0-9_-]{3,40}$/)
    .messages({ "string.pattern.base": "Coupon codes use 3–40 letters, numbers, - or _." }),
  name: Joi.string().trim().min(1).max(100),
  description: Joi.string().trim().max(500).allow("", null),
  discountType: Joi.string().valid("PERCENTAGE", "FIXED", "FREE_SHIPPING"),
  discountValue: Joi.number().integer().min(0).max(10000000)
    .when("discountType", [
      { is: "PERCENTAGE", then: Joi.number().min(1).max(100) },
      { is: "FIXED", then: Joi.number().min(1) },
    ]),
  minimumAmount: Joi.number().integer().min(0).max(10000000).allow(null),
  maximumDiscount: Joi.number().integer().min(0).max(10000000).allow(null),
  usageLimit: Joi.number().integer().min(1).max(10000000).allow(null),
  usagePerUser: Joi.number().integer().min(1).max(10000).allow(null),
  startDate: Joi.date().iso(),
  endDate: Joi.date().iso(),
  isEnabled: Joi.boolean(),
  // Customers the coupon is limited to; an empty list means everyone.
  userIds: Joi.array().items(Joi.number().integer().positive()).max(1000).unique(),
};

const endAfterStart = (value, helpers) =>
  value.startDate && value.endDate && value.endDate <= value.startDate
    ? helpers.message("The end date must be after the start date.")
    : value;

const createCouponSchema = Joi.object(fields)
  .fork(["code", "name", "discountType", "discountValue", "startDate", "endDate"], (f) => f.required())
  .custom(endAfterStart);

const updateCouponSchema = Joi.object(fields).min(1).custom(endAfterStart);

const assignCouponSchema = Joi.object({
  userIds: Joi.array().items(Joi.number().integer().positive()).min(1).max(1000).unique().required(),
});

const couponStatusSchema = Joi.object({ isEnabled: Joi.boolean().required() });

module.exports = { createCouponSchema, updateCouponSchema, assignCouponSchema, couponStatusSchema };

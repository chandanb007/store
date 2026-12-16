const Joi = require("joi");

// Whole, positive quantities only: a negative or fractional quantity would
// lower the order total.
const MAX_LINE_QTY = 99;
const qty = Joi.number().integer().min(1).max(MAX_LINE_QTY).required().messages({
  "number.base": "Quantity must be a number.",
  "number.integer": "Quantity must be a whole number.",
  "number.min": "Quantity must be at least 1.",
  "number.max": `You can add up to ${MAX_LINE_QTY} of an item.`,
  "any.required": "Choose a quantity.",
});
const id = Joi.number().integer().positive().required();

const addToCartSchema = Joi.object({
  cartItems: Joi.array()
    .items(Joi.object({ variantId: id.messages({ "any.required": "Choose a product option." }), qty }))
    .min(1)
    .max(50)
    .required()
    .messages({ "array.min": "Choose an item to add.", "any.required": "Choose an item to add." }),
});

const updateCartItemSchema = Joi.object({ qty });

const couponCodeSchema = Joi.object({
  code: Joi.string().trim().uppercase().max(40).required()
    .messages({ "any.required": "Enter a coupon code.", "string.empty": "Enter a coupon code." }),
});

module.exports = { addToCartSchema, updateCartItemSchema, couponCodeSchema, MAX_LINE_QTY };

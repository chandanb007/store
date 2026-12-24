const Joi = require("joi");

const positiveId = Joi.number().integer().positive().max(2147483647);

// The product fields of the add and edit forms. Variants are checked in
// productService (toVariantData).
const productSchema = Joi.object({
  title: Joi.string().trim().min(2).max(200).required().label("Title"),
  description: Joi.string().trim().max(5000).allow("").default("").label("Description"),
  categoryId: positiveId.required()
    .messages({ "*": "Choose a category." }),
  // Left out: unchanged. Empty: the category's is used.
  gstRate: Joi.number().allow(null, ""),
  hsnCode: Joi.string().allow(null, ""),
  isEnabled: Joi.boolean().empty("").default(true)
    .messages({ "*": "Status must be active or inactive." }),
})
  .messages({
    "any.required": "{#label} is required.",
    "string.empty": "{#label} is required.",
    "string.min": "{#label} must be at least {#limit} characters.",
    "string.max": "{#label} can have up to {#limit} characters.",
  })
  .options({ stripUnknown: true });

module.exports = { productSchema };

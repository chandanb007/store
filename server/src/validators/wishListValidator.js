const Joi = require("joi");

const addToWishListSchema = Joi.object({
  variantIds: Joi.array()
    .items(Joi.number().integer().positive().required())
    .min(1)
    .max(200)
    .required()
    .messages({ "any.required": "Choose an item to save.", "array.includesRequiredUnknowns": "Choose an item to save." }),
});

module.exports = { addToWishListSchema };

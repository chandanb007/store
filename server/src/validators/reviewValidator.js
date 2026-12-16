const Joi = require("joi");

const ratingText = "Choose a rating from 1 to 5 stars.";
const reviewSchema = Joi.object({
  rating: Joi.number().integer().min(1).max(5).required().messages({ "*": ratingText }),
  comment: Joi.string().trim().max(1000).allow("", null)
    .messages({ "string.max": "Keep your review under 1,000 characters." }),
});

const visibilitySchema = Joi.object({ isHidden: Joi.boolean().strict().required() });

module.exports = { reviewSchema, visibilitySchema };

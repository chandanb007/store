const Joi = require("joi");

// Description is optional: an empty one is saved as no description.
const createCategorySchema = Joi.object({
  name: Joi.string()
    .trim()
    .min(3)
    .max(200)
    .required(),
  description : Joi.string().trim().max(200).allow("", null).optional(),
  isEnabled : Joi.boolean().optional()
});

const updateCategorySchema = Joi.object({
  name: Joi.string()
    .trim()
    .min(3)
    .max(200)
    .required(),
  description : Joi.string().trim().max(200).allow("", null).optional(),
  isEnabled : Joi.boolean().optional(),
  removeImage : Joi.boolean().optional() // a new picture is sent as a file instead
});
const deleteCategorySchema = Joi.object({
  id: Joi.number().required()
});  
const getCategorySchema = Joi.object({
    id: Joi.number().integer().positive().required()
});     

module.exports = {
  createCategorySchema,
  updateCategorySchema,
  deleteCategorySchema,
  getCategorySchema
};
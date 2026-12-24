const Joi = require("joi");
const { AREA_KEYS } = require("../helpers/permissions.js");

const firstName = Joi.string().trim().min(1).max(60).required()
  .messages({ "any.required": "Enter a first name.", "string.empty": "Enter a first name." });
const lastName = Joi.string().trim().max(60).allow("", null);
const areas = Joi.array().items(Joi.string().valid(...AREA_KEYS)).unique().min(1).required()
  .messages({ "any.required": "Choose at least one area.", "array.min": "Choose at least one area.", "any.only": "Unknown area.", "array.unique": "An area is listed twice." });

const addStaffSchema = Joi.object({
  firstName,
  lastName,
  email: Joi.string().trim().lowercase().email({ tlds: { allow: false } }).max(254).required()
    .messages({ "string.email": "Enter a valid email address.", "any.required": "Enter an email address.", "string.empty": "Enter an email address." }),
  areas,
  convert: Joi.boolean(),
});
const updateStaffSchema = Joi.object({ firstName, lastName, areas });
const staffStatusSchema = Joi.object({ isEnabled: Joi.boolean().strict().required() });

module.exports = { addStaffSchema, updateStaffSchema, staffStatusSchema };

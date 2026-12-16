const Joi = require("joi");

// Fields shared by create and update. Names allow short real names ("Li", "Al");
// address line 2 and the label may be left empty.
const fields = {
    type: Joi.string().valid("HOME", "OFFICE", "OTHER").label("Address type"),
    label: Joi.string().trim().allow("", null).max(40).label("Label"),
    firstName: Joi.string().trim().min(1).max(60).label("First name"),
    lastName: Joi.string().trim().allow("", null).max(60).label("Last name"),
    isDefault: Joi.boolean(),
    mobile: Joi.string().trim().pattern(/^[6-9]\d{9}$/).label("Mobile number")
        .messages({ "string.pattern.base": "Mobile number must be a 10-digit Indian mobile number." }),
    address1: Joi.string().trim().min(3).max(200).label("Address"),
    address2: Joi.string().trim().allow("", null).max(200).label("Address line 2"),
    city: Joi.string().trim().min(2).max(80).label("City"),
    state: Joi.string().trim().min(2).max(80).label("State"),
    country: Joi.string().trim().min(2).max(80).label("Country"),
    postalCode: Joi.string().trim().pattern(/^[1-9]\d{5}$/).label("PIN code")
        .messages({ "string.pattern.base": "PIN code must be 6 digits." }),
};

const createAddressSchema = Joi.object({
    ...fields,
    type: fields.type.default("HOME"),
    firstName: fields.firstName.required(),
    mobile: fields.mobile.required(),
    address1: fields.address1.required(),
    city: fields.city.required(),
    state: fields.state.required(),
    country: fields.country.default("India"),
    postalCode: fields.postalCode.required(),
});

// Updates may send only the fields that change (e.g. { isDefault: true }).
const updateAddressSchema = Joi.object(fields).min(1);

const deleteAddressSchema = Joi.object({
  id: Joi.number().required()
});  
const getAddressSchema = Joi.object({
    id: Joi.number().integer().positive().required()
});     

module.exports = {
  createAddressSchema,
  updateAddressSchema,
  deleteAddressSchema,
  getAddressSchema
};
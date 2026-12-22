const Joi = require("joi");

const email = Joi.string().trim().lowercase().email({ tlds: { allow: false } }).max(254)
  .messages({ "string.email": "Enter a valid email address.", "any.required": "Enter your email address.", "string.empty": "Enter your email address." });

const registerSchema = Joi.object({
  firstName: Joi.string().trim().min(1).max(60).required()
    .messages({ "any.required": "Enter your first name.", "string.empty": "Enter your first name." }),
  lastName: Joi.string().trim().max(60).allow("", null),
  email: email.required(),
  mobile: Joi.string().trim().pattern(/^[6-9]\d{9}$/).allow("", null)
    .messages({ "string.pattern.base": "Enter a 10-digit mobile number." }),
  // bcrypt only reads the first 72 bytes.
  password: Joi.string().min(8).max(72).required()
    .messages({ "string.min": "Use at least 8 characters for your password.", "any.required": "Choose a password.", "string.empty": "Choose a password." }),
});

const loginSchema = Joi.object({
  email: email.required(),
  password: Joi.string().max(200).required()
    .messages({ "any.required": "Enter your password.", "string.empty": "Enter your password." }),
});

// What a shopper can change on their own profile.
const updateMeSchema = Joi.object({
  firstName: Joi.string().trim().min(1).max(60)
    .messages({ "string.empty": "Enter your first name." }),
  lastName: Joi.string().trim().max(60).allow("", null),
  mobile: Joi.string().trim().pattern(/^[6-9]\d{9}$/).allow("", null)
    .messages({ "string.pattern.base": "Enter a 10-digit mobile number." }),
}).min(1);

const changePasswordSchema = Joi.object({
  currentPassword: Joi.string().max(200).required()
    .messages({ "any.required": "Enter your current password.", "string.empty": "Enter your current password." }),
  newPassword: Joi.string().min(8).max(72).required()
    .messages({ "string.min": "Use at least 8 characters for your new password.", "any.required": "Choose a new password.", "string.empty": "Choose a new password." }),
});

const forgotPasswordSchema = Joi.object({ email: email.required() });

const resetPasswordSchema = Joi.object({
  token: Joi.string().trim().max(2000).required()
    .messages({ "any.required": "This reset link is incomplete. Open the link from the email again.", "string.empty": "This reset link is incomplete. Open the link from the email again." }),
  password: Joi.string().min(8).max(72).required()
    .messages({ "string.min": "Use at least 8 characters for your new password.", "any.required": "Choose a new password.", "string.empty": "Choose a new password." }),
});

module.exports = { registerSchema, loginSchema, updateMeSchema, changePasswordSchema, forgotPasswordSchema, resetPasswordSchema };

const Joi = require("joi");
const AppError = require("../../utils/appError.js");
const { store } = require("../notifications/notificationSettings.js");
const { brandFrom, campaignEmail } = require("../notifications/templates.js");
const sms = require("../notifications/smsService.js");
const { getTheme } = require("../settingsService.js");
const { storeUrl, unsubscribeLink, unsubscribeHeaders } = require("./unsubscribe.js");

/* The words of a campaign: checking them, and turning them into a message. */

const PLACEHOLDERS = {
  EMAIL: ["storeName", "firstName", "email"],
  SMS: ["storeName", "firstName", "storeLink", "unsubscribeLink"],
};
const text = (max, empty) => Joi.string().trim().min(1).max(max).required().messages({ "string.empty": empty, "any.required": empty });
const none = Joi.any().empty(Joi.any()).default(null);
const SCHEMAS = {
  EMAIL: Joi.object({
    subject: text(200, "Enter a subject."),
    heading: text(200, "Enter a heading."),
    message: text(5000, "Enter a message."),
    button: Joi.string().trim().allow("", null).max(40).empty("").default(null),
    buttonUrl: Joi.string().trim().uri({ scheme: ["http", "https"] }).max(500).allow(null).empty("").default(null)
      .messages({ "string.uri": "The button link must start with https:// or http://.", "string.uriCustomScheme": "The button link must start with https:// or http://." }),
    templateId: none,
  }),
  SMS: Joi.object({
    message: text(480, "Enter a message."),
    templateId: Joi.string().trim().pattern(/^[A-Za-z0-9_-]{1,60}$/).allow(null).empty("").default(null)
      .messages({ "string.pattern.base": "The template ID contains only letters and digits." }),
    subject: none, heading: none, button: none, buttonUrl: none,
  }),
};

const checkChannel = (channel) => {
  if (typeof channel !== "string" || !Object.hasOwn(SCHEMAS, channel)) throw new AppError("Choose email or SMS.", 400);
  return channel;
};
const checkContent = (channel, input) => {
  const { value, error } = SCHEMAS[checkChannel(channel)].validate(input ?? {}, { stripUnknown: true });
  if (error) throw new AppError(error.details[0].message.replace(/"/g, ""), 400);
  const fields = channel === "EMAIL" ? ["subject", "heading", "message", "button"] : ["message"];
  store.checkPlaceholders({ name: channel === "EMAIL" ? "a bulk email" : "a bulk SMS", placeholders: PLACEHOLDERS[channel] }, value, fields.filter((f) => value[f]));
  return value;
};

/** The finished message for one customer: { id, email, firstName }. */
const composeFor = async (channel, copy, user) => {
  const unsubscribe = unsubscribeLink(user.id, channel);
  if (channel === "EMAIL") {
    const brand = brandFrom((await getTheme().catch(() => null))?.theme ?? {});
    return { ...campaignEmail(brand, { user, links: { store: storeUrl(), unsubscribe }, copy }), headers: unsubscribeHeaders(user.id) };
  }
  const values = { ...(await sms.customerValues(user)), unsubscribeLink: unsubscribe };
  return sms.compose({ message: copy.message, templateId: copy.templateId || "" }, values);
};
const SAMPLE = { id: 0, email: "asha.verma@example.com", firstName: "Asha" };

module.exports = { PLACEHOLDERS, SAMPLE, checkChannel, checkContent, composeFor };

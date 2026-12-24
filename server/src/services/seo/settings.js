const fs = require("fs/promises");
const path = require("path");
const Joi = require("joi");
const AppError = require("../../utils/appError.js");
const inTurn = require("../../helpers/oneAtATime.js")();

/* What the owner set on the SEO page, in data/seo.json. */
const FILE = path.join(process.env.DATA_DIR || path.join(__dirname, "../../../data"), "seo.json");
const DEFAULTS = { title: "", description: "", googleCode: "", bingCode: "", hidden: false };

const line = (max, label) => Joi.string().trim().replace(/\s+/g, " ").allow("").max(max).label(label);
// Google and Bing show a whole <meta> tag to copy: pasting that works too.
const code = (label) => Joi.string().trim().allow("").max(300).label(label).custom((value, helpers) => {
  const found = /content\s*=\s*["']([^"']*)["']/i.exec(value)?.[1] ?? value;
  return found === "" || /^[\w=-]{10,100}$/.test(found) ? found : helpers.error("string.pattern.base");
});
const schema = Joi.object({
  title: line(70, "Home page title"),
  description: line(200, "Home page description"),
  googleCode: code("Google code"),
  bingCode: code("Bing code"),
  hidden: Joi.boolean().strict().label("Hide the store"),
}).required().messages({
  "string.max": "{#label}: use {#limit} characters or fewer.",
  "string.pattern.base": "{#label}: paste the tag or code exactly as it was shown to you.",
  "string.base": "{#label}: enter text.",
  "boolean.base": "{#label}: choose yes or no.",
});

const readFile = async () => {
  try {
    const { value, error } = schema.validate(JSON.parse(await fs.readFile(FILE, "utf8")), { stripUnknown: true });
    if (error) throw error;
    return { ...DEFAULTS, ...value };
  } catch (error) {
    if (error.code !== "ENOENT") console.error("seo.json unreadable, using defaults:", error.message);
    return { ...DEFAULTS };
  }
};
const read = () => inTurn(readFile);

const save = (input) => {
  const { value, error } = schema.validate(input, { abortEarly: false, stripUnknown: true });
  if (error) throw new AppError(error.details.map((d) => d.message.replace(/"/g, "")).join(" "), 400);
  return inTurn(async () => {
    const next = { ...(await readFile()), ...value };
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    const temp = `${FILE}.${process.pid}.tmp`;
    await fs.writeFile(temp, JSON.stringify(next, null, 2));
    await fs.rename(temp, FILE);
    return next;
  });
};

module.exports = { read, save };

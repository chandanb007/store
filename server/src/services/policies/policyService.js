const fs = require("fs/promises");
const path = require("path");
const Joi = require("joi");
const AppError = require("../../utils/appError.js");
const inTurn = require("../../helpers/oneAtATime.js")();
const { getTheme } = require("../settingsService.js");
const { PAGES, SHIPPING_CHARGE } = require("./policyText.js");

/*
 * Policy pages, kept in server/data/policies.json:
 *   answers  the owner's answers, which the standard wording is written from
 *   pages    { key: { custom, live: { text, at } } }
 * Shoppers only ever see `live`: the exact text the owner published. Changing
 * an answer or the wording shows up in the store after publishing again.
 */
const FILE = process.env.POLICIES_FILE || path.join(__dirname, "../../../data/policies.json");
const KEYS = PAGES.map((page) => page.key);
const MAX_TEXT = 20000;

const line = (max, label) => Joi.string().trim().max(max).pattern(/^[^\r\n]*$/).label(label);
const number = (min, max, label) => Joi.number().integer().min(min).max(max).required().label(label)
  .messages({ "number.base": "{#label}: enter a number.", "any.required": "{#label}: enter a number.", "number.min": `{#label}: enter ${min} to ${max}.`, "number.max": `{#label}: enter ${min} to ${max}.`, "number.integer": "{#label}: enter a whole number." });
const answersSchema = Joi.object({
  businessName: line(120, "Business name").required(),
  address: Joi.string().trim().max(400).required().label("Address"),
  email: line(254, "Email").email({ tlds: { allow: false } }).required(),
  phone: line(20, "Phone").pattern(/^\+?[0-9][0-9 -]{7,18}$/).required().messages({ "string.pattern.base": "Phone: enter a phone number, such as 98765 43210." }),
  hours: line(80, "Hours").allow(""),
  gstin: line(15, "GSTIN").uppercase().pattern(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/).allow("").messages({ "string.pattern.base": "GSTIN: this doesn't look like a GST number. It has 15 letters and digits. Leave it empty if you have none." }),
  grievanceOfficer: line(80, "Person for complaints").required(),
  courtCity: line(80, "City for disputes").required(),
  deliveryMin: number(1, 60, "Fastest delivery"),
  deliveryMax: number(1, 60, "Slowest delivery"),
  returnDays: number(0, 365, "Return days"),
  returnPaidBy: Joi.string().valid("customer", "store").required().label("Who pays for returns"),
  damageDays: number(1, 60, "Days to report damage"),
  refundDays: number(1, 60, "Refund days"),
}).required().messages({ "string.empty": "{#label}: fill this in.", "any.required": "{#label}: fill this in.", "string.max": "{#label}: this is too long.", "string.email": "Email: enter a valid email address." });

const readFile = async () => {
  let saved;
  try {
    saved = JSON.parse(await fs.readFile(FILE, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return { answers: null, pages: {} };
    // Not treated as empty: the next save would then wipe the published pages.
    console.error("policies.json unreadable:", error.message);
    throw new AppError("The saved policy pages couldn't be read.", 500);
  }
  return { answers: saved.answers ?? null, pages: saved.pages ?? {} };
};

const read = () => inTurn(readFile);

// One change at a time, so two saves can't undo each other.
const change = (edit) =>
  inTurn(async () => {
    const data = await readFile();
    await edit(data);
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    const temp = `${FILE}.${process.pid}.tmp`;
    await fs.writeFile(temp, JSON.stringify(data, null, 2));
    await fs.rename(temp, FILE);
    return overview(data);
  });

const storeName = (theme) => theme.logoText || "Our store";
const pageOf = (key) => {
  const page = PAGES.find((p) => p.key === key);
  if (!page) throw new AppError("This page doesn't exist.", 404);
  return page;
};
// What would be published now.
const draftOf = (data, page, name) => data.pages[page.key]?.custom ?? (data.answers ? page.text(data.answers, name) : null);

const overview = async (data) => {
  const saved = data ?? (await read());
  const { theme } = await getTheme();
  const promise = theme.announcementEnabled && /free\s+(shipping|delivery)/i.test(theme.announcement) ? theme.announcement : null;
  return {
    answers: saved.answers,
    // The banner and the policies would contradict each other.
    warning: promise ? `The banner at the top of your store says "${promise}", but every order is charged ₹${SHIPPING_CHARGE} for delivery. Change the banner under Theme & Styling, so it matches your shipping policy.` : null,
    pages: PAGES.map((page) => {
      const text = draftOf(saved, page, storeName(theme));
      const live = saved.pages[page.key]?.live ?? null;
      return {
        key: page.key,
        title: page.title,
        text,
        custom: typeof saved.pages[page.key]?.custom === "string",
        publishedAt: live?.at ?? null,
        changed: Boolean(live) && live.text !== text,
      };
    }),
  };
};

const saveAnswers = (input) => {
  const { value, error } = answersSchema.validate(input, { abortEarly: false, stripUnknown: true });
  if (error) throw new AppError([...new Set(error.details.map((d) => d.message.replace(/"/g, "")))].join(" "), 400);
  if (value.deliveryMax < value.deliveryMin) throw new AppError("Slowest delivery can't be faster than the fastest.", 400);
  return change((data) => { data.answers = value; });
};

/** Saves the owner's own wording, or with null goes back to the standard one. */
const saveText = (key, text) => {
  pageOf(key);
  if (text !== null && typeof text !== "string") throw new AppError("Enter the text of the page.", 400);
  const own = text?.replace(/\r\n?/g, "\n").trim();
  if (own === "") throw new AppError("The page can't be empty. Take it down instead.", 400);
  if (own?.length > MAX_TEXT) throw new AppError(`The page is too long: at most ${MAX_TEXT.toLocaleString("en-IN")} characters.`, 400);
  return change((data) => { data.pages[key] = { ...data.pages[key], custom: own ?? null }; });
};

const publish = (keys) => {
  if (!Array.isArray(keys) || !keys.length || keys.some((key) => !KEYS.includes(key))) throw new AppError("Choose the pages to publish.", 400);
  return change(async (data) => {
    if (!data.answers) throw new AppError("Fill in your business details first.", 400);
    const { theme } = await getTheme();
    for (const key of new Set(keys)) {
      const text = draftOf(data, pageOf(key), storeName(theme));
      if (data.pages[key]?.live?.text === text) continue; // the date only moves when the text does
      data.pages[key] = { ...data.pages[key], live: { text, at: new Date().toISOString(), delivery: [data.answers.deliveryMin, data.answers.deliveryMax], returns: { returnDays: data.answers.returnDays, damageDays: data.answers.damageDays } } };
    }
  });
};
const unpublish = (key) => {
  pageOf(key);
  return change((data) => { data.pages[key] = { ...data.pages[key], live: null }; });
};

// ---------- for shoppers ----------

const listPublished = async () => {
  const { pages } = await read();
  const [from, to] = pages.shipping?.live?.delivery ?? [];
  return {
    pages: PAGES.filter(({ key }) => pages[key]?.live).map(({ key, title }) => ({ key, title })),
    // The confirmation page promises the same delivery time as the policy.
    deliveryTime: from ? (from === to ? `${from} working ${from === 1 ? "day" : "days"}` : `${from}–${to} working days`) : null,
  };
};
const getAnswers = async () => (await read()).answers;

/** How long customers can return things: as published, else as answered, else 7 days (2 for damage). */
const returnRules = async () => {
  const { answers, pages } = await read();
  const { returnDays, damageDays } = pages.refunds?.live?.returns ?? answers ?? { returnDays: 7, damageDays: 2 };
  return { returnDays, damageDays };
};
const getPublished = async (key) => {
  const page = pageOf(key);
  const live = (await read()).pages[key]?.live;
  if (!live) throw new AppError("This page doesn't exist.", 404);
  return { key, title: page.title, text: live.text, updatedAt: live.at };
};

module.exports = { overview: () => overview(), saveAnswers, saveText, publish, unpublish, listPublished, getPublished, returnRules, getAnswers };

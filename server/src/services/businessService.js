const fs = require("fs");
const path = require("path");
const Joi = require("joi");
const prisma = require("../config/prisma.js");
const AppError = require("../utils/appError.js");
const { RATES, STATES, findState, isValidGstin } = require("../helpers/gst.js");

/*
 * Who the seller is, as printed on invoices and emails, and the GST settings.
 * Kept in server/data/business.json. Until the owner saves it, the COMPANY_
 * values of .env are used and the store counts as not GST-registered.
 */
const FILE = process.env.BUSINESS_FILE || path.join(__dirname, "../../data/business.json");
let cache;
const read = () => {
  if (cache !== undefined) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch (error) {
    // An unreadable file must stop invoices, not print them without GST.
    if (error.code !== "ENOENT") throw new AppError("The saved business details couldn't be read.", 500);
    cache = null;
  }
  return cache;
};

const fromEnv = () => {
  const env = process.env;
  const clean = (text) => (text ?? "").trim().replace(/,$/, "");
  return {
    name: clean(env.COMPANY_NAME),
    address: [env.COMPANY_ADD_LINE1, env.COMPANY_ADD_LINE2, [clean(env.COMPANY_CITY), clean(env.POSTAL_CODE)].filter(Boolean).join(" ")].map(clean).filter(Boolean).join("\n"),
    state: "", email: clean(env.COMPANY_EMAIL), phone: clean(env.COMPANY_PHONE),
    // The note in .env calls every invoice a GST tax invoice, so it isn't used.
    invoiceNote: "", signatory: clean(env.COMPANY_AUTH_SIGNATORY),
    gstRegistered: false, gstin: "", defaultRate: null,
  };
};

/** The seller's details in use now. */
const company = () => {
  const details = read() ?? fromEnv();
  return { ...details, addressLine: details.address.replace(/\s*\n\s*/g, ", "), gstin: details.gstRegistered ? details.gstin : "", saved: Boolean(read()) };
};

/** The same for emails, which must go out even if the saved details can't be read. */
const contact = () => {
  try {
    return company();
  } catch {
    const details = fromEnv();
    return { ...details, addressLine: details.address.replace(/\n/g, ", ") };
  }
};

const line = (max, label) => Joi.string().trim().max(max).pattern(/^[^\r\n]*$/).label(label);
const schema = Joi.object({
  name: line(120, "Business name").required(),
  address: Joi.string().trim().max(400).required().label("Address"),
  state: Joi.string().valid(...STATES.map((s) => s.name)).required().label("State").messages({ "any.only": "State: choose your state." }),
  email: line(254, "Email").email({ tlds: { allow: false } }).required().messages({ "string.email": "Email: enter a valid email address." }),
  phone: line(20, "Phone").pattern(/^\+?[0-9][0-9 -]{7,18}$/).required().messages({ "string.pattern.base": "Phone: enter a phone number, such as 98765 43210." }),
  invoiceNote: Joi.string().trim().max(500).allow("").default("").label("Note on invoices"),
  signatory: line(80, "Name of the person who signs").allow("").default(""),
  gstRegistered: Joi.boolean().required(),
  gstin: Joi.string().trim().uppercase().allow("").max(15).default("").label("GSTIN"),
  defaultRate: Joi.number().valid(...RATES).allow(null).empty("").default(null).label("Usual GST rate").messages({ "any.only": "Usual GST rate: choose a rate from the list." }),
}).required().messages({ "string.empty": "{#label}: fill this in.", "any.required": "{#label}: fill this in.", "string.max": "{#label}: this is too long." });

const saveDetails = async (input) => {
  const { value, error } = schema.validate(input, { abortEarly: false, stripUnknown: true });
  if (error) throw new AppError([...new Set(error.details.map((d) => d.message.replace(/"/g, "")))].join(" "), 400);
  if (value.gstRegistered) {
    if (!isValidGstin(value.gstin)) throw new AppError("GSTIN: this isn't a valid GST number. Check it against your certificate.", 400);
    if (value.gstin.slice(0, 2) !== findState(value.state).code) throw new AppError(`GSTIN: this number belongs to another state, not ${value.state}.`, 400);
    if (value.defaultRate === null) throw new AppError("Usual GST rate: choose a rate. It's used for products without their own.", 400);
  }
  read(); // a damaged file is reported, not overwritten
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const temp = `${FILE}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value, null, 2));
  fs.renameSync(temp, FILE);
  cache = value;
  return overview();
};

const HSN = /^(\d{4}|\d{6}|\d{8})$/;
const readRate = (value) => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "object" || !RATES.includes(Number(value))) throw new AppError(`The GST rate must be one of ${RATES.join(", ")}.`, 400);
  return Number(value);
};
const readHsn = (value) => {
  const code = String(value ?? "").replace(/\s/g, "");
  if (!code) return null;
  if (!HSN.test(code)) throw new AppError(`"${code.slice(0, 20)}" isn't an HSN code. It has 4, 6 or 8 digits.`, 400);
  return code;
};

/** Saves the rate and HSN code of several categories. */
const saveCategories = async (list) => {
  if (!Array.isArray(list) || !list.length || list.length > 1000) throw new AppError("There is nothing to save.", 400);
  const changes = list.map((c) => {
    if (!Number.isInteger(c?.id) || c.id < 1) throw new AppError("One of the categories couldn't be read.", 400);
    return { id: c.id, data: { gstRate: readRate(c.gstRate), hsnCode: readHsn(c.hsnCode) } };
  });
  await prisma.$transaction(changes.map(({ id, data }) => prisma.category.update({ where: { id }, data })));
  return overview();
};

const overview = async () => {
  const live = { deletedAt: null };
  // Nothing saved yet: start from what was answered for the policy pages.
  // Loaded here, as the policy pages use checkoutService, which needs this file.
  const answers = read() ? null : await require("./policies/policyService.js").getAnswers();
  const start = answers && { name: answers.businessName, address: answers.address, email: answers.email, phone: answers.phone, gstin: answers.gstin };
  const [categories, products, withoutHsn, withoutRate] = await Promise.all([
    prisma.category.findMany({
      where: live, orderBy: { name: "asc" },
      select: { id: true, name: true, hsnCode: true, gstRate: true, _count: { select: { products: { where: live } } } },
    }),
    prisma.product.count({ where: live }),
    prisma.product.count({ where: { ...live, hsnCode: null, category: { hsnCode: null } } }),
    prisma.product.count({ where: { ...live, gstRate: null, category: { gstRate: null } } }),
  ]);
  return {
    saved: Boolean(read()), details: read() ?? { ...fromEnv(), ...start }, rates: RATES, states: STATES.map((s) => s.name),
    categories: categories.map(({ _count, ...c }) => ({ ...c, products: _count.products })),
    products, withoutHsn, withoutRate,
  };
};

/** The GST to record on order lines: Map of product id to { gstRate, hsnCode }. Empty values when not registered. */
const taxOfProducts = async (db, productIds) => {
  const { gstin, defaultRate } = company();
  if (!gstin) return new Map();
  const products = await db.product.findMany({
    where: { id: { in: [...new Set(productIds)] } },
    select: { id: true, gstRate: true, hsnCode: true, category: { select: { gstRate: true, hsnCode: true } } },
  });
  return new Map(products.map((p) => [p.id, { gstRate: p.gstRate ?? p.category?.gstRate ?? defaultRate, hsnCode: p.hsnCode ?? p.category?.hsnCode ?? null }]));
};

// For the Clear Cache page: the file is read again when it's next needed.
const isInMemory = () => cache !== undefined;
const forget = () => { cache = undefined; };

module.exports = { isInMemory, forget, company, contact, overview, saveDetails, saveCategories, taxOfProducts, readRate, readHsn };

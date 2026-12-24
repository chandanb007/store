const fs = require("fs/promises");
const path = require("path");
const Joi = require("joi");
const AppError = require("../utils/appError.js");
const inTurn = require("../helpers/oneAtATime.js")();

/*
 * Store-wide appearance settings, kept in server/data/theme.json so every
 * visitor gets the same look (they used to live in the admin's browser only).
 * nodemon watches src/*.js only, so saving this file doesn't restart the server.
 */
const THEME_FILE = process.env.THEME_FILE || path.join(__dirname, "../../data/theme.json");
const DATA_DIR = path.dirname(THEME_FILE);

// Google Fonts families offered for headings (must match the admin page).
const HEADING_FONTS = [
  "Playfair Display",
  "Cormorant Garamond",
  "Lora",
  "Cinzel",
  "Prata",
  "DM Serif Display",
  "Outfit",
  "Manrope",
  "Space Grotesk",
  "Lexend",
  "Sora",
];

const THEME_DEFAULTS = {
  primaryGold: "#b89047",
  secondaryMaroon: "#2563eb",
  bgLight: "#f8fafc",
  bgDark: "#0b0f19",
  serifFont: "Outfit",
  radius: "12px",
  logoText: "CASA'LUX",
  logoSubtext: "TREASURES • EST. 2026",
  tagline: "Magnificent Living & Household Masterpieces",
  announcementEnabled: true,
  announcement: "✨ Celebratory Offer: Free shipping on all magnificent collections above ₹5,000 ✨",
  // What first-time visitors see before choosing: "system", "light" or "dark".
  defaultMode: "system",
};

const hex = Joi.string().trim().pattern(/^#[0-9a-fA-F]{6}$/).lowercase()
  .messages({ "string.pattern.base": "{#label} must be a colour like #b89047." });

const themeSchema = Joi.object({
  primaryGold: hex.label("Primary colour"),
  secondaryMaroon: hex.label("Secondary colour"),
  bgLight: hex.label("Light background"),
  bgDark: hex.label("Dark background"),
  serifFont: Joi.string().valid(...HEADING_FONTS).label("Heading font"),
  radius: Joi.string().pattern(/^(?:[0-9]|[12][0-9]|3[0-2])px$/).label("Corner roundness")
    .messages({ "string.pattern.base": "Corner roundness must be between 0px and 32px." }),
  logoText: Joi.string().trim().min(1).max(30).label("Store name"),
  logoSubtext: Joi.string().trim().allow("").max(40).label("Line under the name"),
  tagline: Joi.string().trim().allow("").max(120).label("Tagline"),
  announcementEnabled: Joi.boolean(),
  announcement: Joi.string().trim().allow("").max(160).label("Announcement"),
  defaultMode: Joi.string().valid("system", "light", "dark").label("Default mode"),
}).options({ stripUnknown: true });

const readFile = async () => {
  try {
    const saved = JSON.parse(await fs.readFile(THEME_FILE, "utf8"));
    // Keep each saved value that still validates; anything else falls back to its default.
    const theme = { ...THEME_DEFAULTS };
    for (const [key, raw] of Object.entries(saved && typeof saved === "object" ? saved : {})) {
      if (!(key in THEME_DEFAULTS)) continue;
      const { value, error } = themeSchema.validate({ [key]: raw });
      if (!error) theme[key] = value[key];
    }
    return theme;
  } catch (error) {
    if (error.code !== "ENOENT") console.error("theme.json unreadable, using defaults:", error.message);
    return { ...THEME_DEFAULTS };
  }
};

const readTheme = () => inTurn(readFile);

const getTheme = async () => ({ theme: await readTheme(), defaults: THEME_DEFAULTS, fonts: HEADING_FONTS });

// Partial updates are merged into the saved theme.
const saveTheme = async (changes = {}) => {
  const { value, error } = themeSchema.validate(changes, { abortEarly: false });
  if (error) {
    throw new AppError(error.details.map((d) => d.message.replace(/"/g, "")).join(" "), 400);
  }
  return inTurn(async () => {
    const theme = { ...(await readFile()), ...value };
    await fs.mkdir(DATA_DIR, { recursive: true });
    // Write to a temp file then rename, so a crash never leaves half a file.
    const temp = `${THEME_FILE}.${process.pid}.tmp`;
    await fs.writeFile(temp, JSON.stringify(theme, null, 2));
    await fs.rename(temp, THEME_FILE);
    return theme;
  });
};

const resetTheme = async () => {
  await inTurn(() => fs.rm(THEME_FILE, { force: true }));
  return { ...THEME_DEFAULTS };
};

module.exports = { getTheme, saveTheme, resetTheme, THEME_DEFAULTS, HEADING_FONTS, THEME_FILE };

const fs = require("fs");
const path = require("path");

// Invoice templates are read once and kept in memory.
const cache = new Map();
const load = (relativePath) => {
  if (!cache.has(relativePath)) {
    cache.set(relativePath, fs.readFileSync(path.join(__dirname, "../../templates", relativePath), "utf8"));
  }
  return cache.get(relativePath);
};

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);

// Marks HTML built here (already escaped) so fill() inserts it as is.
const raw = (html) => ({ html: String(html ?? "") });

// Puts values into {{name}} placeholders in one pass. Text is escaped, so a
// name or address typed by a shopper can never add markup to the invoice.
const fill = (template, values) =>
  template.replace(/\{\{(\w+)\}\}/g, (placeholder, key) => {
    if (!(key in values)) return placeholder;
    const value = values[key];
    return value && typeof value === "object" && "html" in value ? value.html : escapeHtml(value);
  });

const forgetTemplates = () => cache.clear();

module.exports = { load, forgetTemplates, fill, raw, escapeHtml };

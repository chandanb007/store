const fs = require("fs");
const path = require("path");
const { DIR } = require("./env");
const { until } = require("./app");

const FOLDER = path.join(DIR, "outbox");
/** Names of the saved emails of one kind to one address (names end with both). */
const mails = (kind, to) => {
  if (!fs.existsSync(FOLDER)) return [];
  const plain = (text) => text.replace(/[^a-z0-9-]+/gi, "-");
  const end = `_${plain(kind)}_${plain(to)}`.toLowerCase();
  return fs.readdirSync(FOLDER).filter((name) => name.endsWith(".html") && name.slice(0, -5).toLowerCase().endsWith(end)).sort();
};
/** The newest one, once it has been written: { html, eml }. */
const readMail = async (kind, to, ms = 5000) => {
  const name = await until(() => mails(kind, to).at(-1), `the ${kind} email to ${to}`, ms);
  const html = await until(() => fs.readFileSync(path.join(FOLDER, name), "utf8"), "the email's text");
  return { html, eml: fs.readFileSync(path.join(FOLDER, name.replace(/html$/, "eml")), "utf8") };
};

/** The text of the newest saved SMS of one kind to one number, once it's there. */
const readSms = (kind, phone, ms = 5000) => until(() => {
  if (!fs.existsSync(FOLDER)) return null;
  const end = `_sms_${kind.replace(/[^a-z0-9-]+/gi, "-")}_${phone.replace(/\D/g, "")}.txt`;
  const name = fs.readdirSync(FOLDER).filter((n) => n.endsWith(end)).sort().at(-1);
  return name && fs.readFileSync(path.join(FOLDER, name), "utf8");
}, `the ${kind} SMS to ${phone}`, ms);

module.exports = { mails, readMail, readSms };

const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const { DIR } = require("./env");

/** A form as the admin pages send it. Lists and objects are sent as JSON; files: [[field, file name, content, type]] */
const form = (fields = {}, files = []) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    if (value !== undefined) data.append(name, typeof value === "object" && value !== null ? JSON.stringify(value) : String(value));
  }
  for (const [field, name, content, type = "image/png"] of files) data.append(field, new Blob([content], { type }), name);
  return data;
};

/** A small real picture. */
const photo = (color = "red") => sharp({ create: { width: 8, height: 8, channels: 3, background: color } }).png().toBuffer();

/** Every uploaded file on disk, in the test's own folder. */
const uploads = () => {
  const folder = path.join(DIR, "uploads");
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name).sort();
};

module.exports = { form, photo, uploads };

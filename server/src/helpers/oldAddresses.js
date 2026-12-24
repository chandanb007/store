const fs = require("fs");
const path = require("path");
const inTurn = require("./oneAtATime.js")();

/*
 * Web addresses that products and categories had before they were renamed, in
 * data/old-addresses.json: { product: { "old-name": 12 }, category: {} }.
 * Links on Google and in messages keep working: they lead to the new address.
 */
const FILE = path.join(process.env.DATA_DIR || path.join(__dirname, "../../data"), "old-addresses.json");
let cache;
const read = () => {
  if (cache) return cache;
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") console.error("old-addresses.json unreadable:", error.message);
  }
  cache = { product: { ...saved?.product }, category: { ...saved?.category } };
  return cache;
};

/** The id of what used to be at this address, or null. Look for a current one first. */
const findOld = (kind, slug) => (Object.hasOwn(read()[kind], slug) ? read()[kind][slug] : null);

/** Never fails: the rename itself is saved already. */
const rememberOld = (kind, slug, id) => inTurn(async () => {
  const all = read();
  const next = { ...all, [kind]: { ...all[kind], [slug]: id } };
  const temp = `${FILE}.${process.pid}.tmp`;
  await fs.promises.mkdir(path.dirname(FILE), { recursive: true });
  await fs.promises.writeFile(temp, JSON.stringify(next, null, 2));
  await fs.promises.rename(temp, FILE);
  cache = next;
}).catch((error) => console.error("The old web address wasn't saved:", error.message));

module.exports = { findOld, rememberOld };

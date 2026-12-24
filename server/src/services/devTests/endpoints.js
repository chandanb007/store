const fs = require("fs");
const path = require("path");

/*
 * Which endpoints have no in-depth tests. Each test file that starts the store
 * leaves a note of the endpoints that gave it a successful answer
 * (test/helpers/app.js). access.test.js asks all of them, only to see who is
 * let in, so it doesn't count.
 *
 * Also run by itself after `npm test`: node src/services/devTests/endpoints.js
 */
const NOTES = ".tmp/endpoints";
const NOT_IN_DEPTH = "api/access.test.js";

/** { total, untested: ["GET /api/cart", ...] }, or null while a file in api/ has never been run. */
const checkEndpoints = (testsFolder) => {
  const notes = [];
  try {
    const files = fs.readdirSync(path.join(testsFolder, "api")).filter((name) => name.endsWith(".test.js"));
    for (const name of files) {
      const file = path.join(testsFolder, NOTES, `${name}.json`);
      notes.push({ id: `api/${name}`, at: fs.statSync(file).mtimeMs, ...JSON.parse(fs.readFileSync(file, "utf8")) });
    }
  } catch {
    return null; // not run yet, or being written right now
  }
  if (!notes.length) return null;
  const { routes } = notes.reduce((a, b) => (b.at > a.at ? b : a)); // the newest knows the endpoints as they are now
  const used = new Set(notes.filter((n) => n.id !== NOT_IN_DEPTH).flatMap((n) => n.used));
  return { total: routes.length, untested: routes.filter((route) => !used.has(route)).sort() };
};

module.exports = { checkEndpoints, NOTES };

if (require.main === module) {
  const result = checkEndpoints(path.join(__dirname, "../../../test"));
  if (!result) console.log("\nRun all tests to see whether every endpoint is tested in depth.");
  else if (!result.untested.length) console.log(`\nAll ${result.total} endpoints are tested in depth.`);
  else console.warn(`\nWARNING: no in-depth tests for ${result.untested.length} of ${result.total} endpoints:\n${result.untested.map((r) => `  ${r}`).join("\n")}\nNo test gets a successful answer from them. See test/README.md.`);
}

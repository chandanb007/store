const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { spawn } = require("child_process");
const { pathToFileURL } = require("url");
const AppError = require("../../utils/appError.js");
const { checkEndpoints, NOTES } = require("./endpoints.js");

/*
 * Runs the API tests (server/test) for the admin's API Tests page.
 *
 * Only when DEV_MODE=TRUE, and never in production: it starts programs on this
 * computer. Only files found in the test folder can be run. The tests use their
 * own empty database (test/helpers/env.js), so the store's data is safe.
 */
const TESTS = process.env.DEV_TESTS_DIR || path.join(__dirname, "../../../test");
const RESULTS = process.env.DEV_TEST_RESULTS_FILE || path.join(__dirname, "../../../data/test-results.json");
const TIME_LIMIT = 5 * 60000;

const isEnabled = () => String(process.env.DEV_MODE).toUpperCase() === "TRUE" && process.env.NODE_ENV !== "production" && fs.existsSync(TESTS);

const ABOUT = {
  "api/access.test.js": ["Who can use what", "Every endpoint refuses the wrong people and lets the right ones in."],
  "api/auth.test.js": ["Sign-in and accounts", "Registering, signing in, passwords and reset links."],
  "api/addresses.test.js": ["Addresses", "Customers' delivery addresses."],
  "api/cart.test.js": ["Cart", "Adding items, stock, and coupons in the cart."],
  "api/coupons.test.js": ["Coupons", "Creating and changing discount codes."],
  "api/checkout.test.js": ["Checkout", "Placing orders: totals, stock and double clicks."],
  "api/payments.test.js": ["Online payment", "Paying through Razorpay, refunds and settings."],
  "api/orders.test.js": ["Orders", "Customers' orders and order processing."],
  "api/returns.test.js": ["Returns", "Asking for, approving and refunding returns."],
  "api/invoices.test.js": ["Invoices and GST", "PDF invoices, GST numbers and order emails."],
  "api/products.test.js": ["Products", "Adding, editing, deleting and listing products, and the shop page."],
  "api/product-photos.test.js": ["Product photos", "Uploading, choosing and removing photos."],
  "api/product-import.test.js": ["Bulk import", "Checking and importing product sheets."],
  "api/categories.test.js": ["Categories", "Creating, hiding, deleting and restoring categories."],
  "api/pictures.test.js": ["Profile and category pictures", "Uploading, replacing and removing them, and where they show."],
  "api/reviews.test.js": ["Reviews", "Who may write one, ratings and hidden reviews."],
  "api/wishlist.test.js": ["Wishlist", "Saving and removing products for later."],
  "api/customers.test.js": ["Customers", "The customer list, one customer's page and blocking."],
  "api/tracking.test.js": ["Order tracking", "The invoice's tracking link and what it shows."],
  "api/dashboard.test.js": ["Stats overview", "Sales figures, charts, stock warnings and the monthly goal."],
  "api/reports.test.js": ["Reports", "Sales, products, stock, customers, coupons and operations."],
  "api/staff.test.js": ["Staff accounts", "Invitations, areas, switching off and removing access."],
  "api/policies.test.js": ["Policy pages", "Writing, publishing and taking down policy pages."],
  "api/store-settings.test.js": ["Theme and GST settings", "The store's look, business details, GST rates and HSN codes."],
  "api/notifications.test.js": ["Emails", "Wording, previews, switching off and the mail provider."],
  "api/sms.test.js": ["SMS", "Wording, phone numbers and the SMS companies."],
  "api/campaigns.test.js": ["Bulk messages", "Audiences, sending, pausing, failures and unsubscribing."],
  "api/dev-tests.test.js": ["This page", "Developer mode and running tests from here."],
  "api/backups.test.js": ["Backups", "Copies of the database, by hand and at the chosen time."],
  "api/seo.test.js": ["Search engines", "Page titles, descriptions, sitemap, moved and missing pages."],
  "api/cache.test.js": ["Clear Cache page", "What gets cleared, and that photos and settings stay."],
  "unit/cart.test.js": ["Cart totals", "How totals and discounts are worked out."],
  "unit/gst.test.js": ["GST amounts", "Tax inside prices, states and GST numbers."],
  "unit/helpers.test.js": ["Refunds, permissions and codes", "Refund amounts, invoice numbers, signatures and photo links."],
};

// Skips folders such as .tmp: running tests make and delete those all the time.
const listFiles = (folder = "") =>
  fs.readdirSync(path.join(TESTS, folder), { withFileTypes: true }).filter((entry) => !entry.name.startsWith(".") && entry.name !== "node_modules")
    .flatMap((entry) => {
      const name = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.isDirectory()) return listFiles(name);
      return entry.isFile() && name.endsWith(".test.js") ? [name] : [];
    }).sort();
const describe = (id) => {
  const [title, about] = ABOUT[id] ?? [path.basename(id, ".test.js").replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase()), ""];
  return { id, title, about, kind: id.startsWith("unit/") ? "calculations" : "api" };
};

// ---------- results ----------

/** { run: { status, startedAt, finishedAt, files }, results: { [file]: { status, ms, ranAt, tests, output } } } */
let state;
const load = () => {
  if (state) return state;
  try {
    state = JSON.parse(fs.readFileSync(RESULTS, "utf8"));
  } catch {
    state = {}; // none yet, or unreadable: they're made again by the next run
  }
  state.run ??= null;
  state.results ??= {};
  return state;
};
const save = () => {
  try {
    fs.mkdirSync(path.dirname(RESULTS), { recursive: true });
    fs.writeFileSync(RESULTS, JSON.stringify(state));
  } catch (error) {
    console.warn(`[tests] the results weren't saved: ${error.message}`);
  }
};

let child = null;
let stopping = false;

const overview = () => {
  const { run, results } = load();
  return { running: Boolean(child), run, files: listFiles().map((id) => ({ ...describe(id), result: results[id] ?? null })), endpoints: checkEndpoints(TESTS) };
};

// ---------- running ----------

// Only what programs need to start: none of the store's settings or secrets.
const PASSED_ON = /^(path|pathext|systemroot|systemdrive|windir|comspec|temp|tmp|tmpdir|home|homedrive|homepath|userprofile|appdata|localappdata|programdata|programfiles.*|lang|puppeteer_.*)$/i;
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => PASSED_ON.test(name)));

/** Stops the tests and everything they started (each file is a program of its own). */
const killAll = (running) => {
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(running.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }).on("error", () => running.kill());
    return;
  }
  try {
    process.kill(-running.pid, "SIGKILL");
  } catch {
    running.kill("SIGKILL");
  }
};

const shortStack = (stack) => (stack ?? "").split("\n").filter((line) => /^\s+at /.test(line) && !/node:|node_modules/.test(line)).slice(0, 6)
  .map((line) => line.trim().replace(path.dirname(TESTS) + path.sep, "")).join("\n");

const record = (event) => {
  if (stopping) return; // a file that was cut off reports itself as failed
  const id = path.relative(TESTS, path.resolve(TESTS, event.file)).replace(/\\/g, "/");
  const result = state.results[id];
  if (!result || !state.run.files.includes(id)) return;
  if (event.type === "file-start") result.status = "running";
  if (event.type === "output") result.output = (result.output + event.text).slice(-6000);
  if (event.type === "file-end") {
    result.ms = Math.round(event.ms);
    result.status = event.passed ? "passed" : "failed";
  }
  if (event.type === "test") {
    result.tests.push({
      group: event.group, name: event.name, status: event.status, ms: Math.round(event.ms), line: event.line,
      ...(event.status === "failed" && { error: event.error.slice(0, 4000), stack: shortStack(event.stack) }),
    });
  }
};

const finish = (problem) => {
  for (const id of state.run.files) {
    const result = state.results[id];
    // A file that broke before its first test only leaves its output.
    if (["waiting", "running"].includes(result.status)) result.status = stopping ? "stopped" : "failed";
    if (result.status !== "failed" || result.tests.some((t) => t.status === "failed")) result.output = "";
    else result.output ||= problem || "It stopped before it was done.";
  }
  const failed = state.run.files.some((id) => state.results[id].status === "failed");
  Object.assign(state.run, { status: stopping ? "stopped" : failed ? "failed" : "passed", finishedAt: new Date().toISOString() });
  child = null;
  save();
};

/** Starts the chosen files, or all. Returns at once: overview() shows how it's going. */
const start = (input) => {
  if (child) throw new AppError("The tests are already running.", 409);
  const all = listFiles();
  const wanted = input?.files;
  if (wanted !== undefined && (!Array.isArray(wanted) || !wanted.length || !wanted.every((id) => all.includes(id)))) throw new AppError("Choose tests from the list.", 400);
  const files = wanted ? all.filter((id) => wanted.includes(id)) : all;
  if (!files.length) throw new AppError("There are no tests to run.", 400);

  const { results } = load();
  const startedAt = new Date().toISOString();
  for (const id of Object.keys(results)) if (!all.includes(id)) delete results[id];
  for (const id of files) {
    const before = results[id];
    // How many to expect, for the progress bar. A stopped run doesn't know.
    const expected = before && before.status !== "stopped" ? before.tests.length : before?.expected ?? null;
    results[id] = { status: "waiting", ms: null, ranAt: startedAt, tests: [], output: "", expected };
  }
  state.run = { status: "running", startedAt, finishedAt: null, files };
  stopping = false;

  const running = spawn(process.execPath, ["--test", "--test-force-exit", `--test-reporter=${pathToFileURL(path.join(__dirname, "reporter.js"))}`, "--test-reporter-destination=stdout", ...files], {
    cwd: TESTS, env: cleanEnv(), stdio: ["ignore", "pipe", "pipe"], windowsHide: true, detached: process.platform !== "win32",
  });
  child = running;
  let problem = "";
  const limit = setTimeout(() => { problem = "It took longer than 5 minutes and was stopped."; killAll(running); }, TIME_LIMIT);
  limit.unref();
  running.stderr.on("data", (chunk) => { problem = (problem + chunk).slice(-4000); });
  const lines = readline.createInterface({ input: running.stdout });
  lines.on("line", (line) => {
    try {
      record(JSON.parse(line));
    } catch { /* not one of the reporter's lines */ }
  });
  // Both the program and its last lines must be done.
  const read = new Promise((resolve) => { lines.once("close", resolve); });
  const ended = new Promise((resolve) => {
    running.once("close", resolve);
    running.once("error", (error) => { problem = `The tests couldn't be started: ${error.message}`; lines.close(); resolve(); });
  });
  Promise.all([read, ended]).then(() => { clearTimeout(limit); finish(problem); });
  return overview();
};

const stop = () => {
  if (!child) throw new AppError("The tests aren't running.", 409);
  stopping = true;
  killAll(child);
  return overview();
};

// ---------- for the Clear Cache page ----------

const LEFTOVERS = path.join(TESTS, ".tmp");
const isRunning = () => Boolean(child);
/** The saved results, and the notes on which endpoints were tested. */
const resultFiles = async () => {
  const notes = path.join(TESTS, NOTES);
  const names = await fs.promises.readdir(notes).catch(() => []);
  const sizes = await Promise.all([RESULTS, ...names.map((name) => path.join(notes, name))].map(async (file) => {
    const info = await fs.promises.stat(file).catch(() => null);
    return info?.isFile() ? [{ file, bytes: info.size }] : [];
  }));
  return sizes.flat();
};
const forgetResults = () => { state = undefined; };

module.exports = { isEnabled, overview, start, stop, LEFTOVERS, isRunning, resultFiles, forgetResults };

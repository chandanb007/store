const fs = require("fs/promises");
const path = require("path");
const AppError = require("../utils/appError.js");
const oneAtATime = require("../helpers/oneAtATime.js");
const photoSizes = require("../helpers/photoSizes.js");
const invoices = require("../helpers/invoice/invoiceGenerator.js");
const business = require("./businessService.js");
const payments = require("./payments/paymentSettings.js");
const notifications = require("./notifications/notificationSettings.js");
const { OUTBOX_DIR } = require("./notifications/mailer.js");
const testRunner = require("./devTests/testRunner.js");

/*
 * The Clear Cache page (developer mode only): what the store keeps to be
 * faster, and files left over from its work.
 *
 * The page only sends names from CACHES below, never a path. Uploaded photos,
 * return photos, saved settings, backups and the database aren't listed, so
 * they can't be cleared from here.
 */
const DATA = process.env.DATA_DIR || path.join(__dirname, "../../data");
const HISTORY = path.join(DATA, "cache-history.json");
const MAX_HISTORY = 5;
const LEFT_OVER_AFTER = 60 * 60000; // younger ones may belong to a save or test that is still going

// ---------- files ----------

/** Every file in a folder and the folders in it. Links are skipped, never followed. */
const filesIn = async (folder) => {
  const found = [];
  let entries;
  try {
    entries = await fs.readdir(folder, { withFileTypes: true });
  } catch {
    return found; // not made yet, or just deleted
  }
  for (const entry of entries) {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) found.push(...(await filesIn(file)));
    else if (entry.isFile()) {
      const info = await fs.stat(file).catch(() => null);
      if (info) found.push({ file, bytes: info.size, changed: info.mtimeMs });
    }
  }
  return found;
};
const sizeOf = (files) => ({ count: files.length, bytes: files.reduce((sum, f) => sum + f.bytes, 0) });

/** Deletes what it can. A file that is in use stays and is counted in `kept`. */
const deleteFiles = async (files) => {
  const gone = [];
  for (const file of files) {
    try {
      await fs.rm(file.file);
      gone.push(file);
    } catch (error) {
      if (error.code !== "ENOENT") console.error(`[cache] ${file.file} wasn't deleted: ${error.message}`);
    }
  }
  const left = await Promise.all(files.filter((f) => !gone.includes(f)).map((f) => fs.access(f.file).then(() => true, () => false)));
  return { ...sizeOf(gone), kept: left.filter(Boolean).length };
};
const folder = (list) => ({ look: async () => sizeOf(await list()), clear: async () => deleteFiles(await list()) });

// Half-written settings (goals.json.1234.tmp) and databases of tests that were stopped.
const leftovers = async () => {
  const names = await fs.readdir(DATA).catch(() => []);
  const saves = (await Promise.all(names.filter((name) => /\.\d+\.tmp$/.test(name)).map(async (name) => {
    const file = path.join(DATA, name);
    const info = await fs.stat(file).catch(() => null);
    return info?.isFile() ? [{ file, bytes: info.size, changed: info.mtimeMs }] : [];
  }))).flat();
  const runs = (await fs.readdir(testRunner.LEFTOVERS).catch(() => [])).filter((name) => name.startsWith("run-"));
  const tests = [];
  for (const name of runs) {
    const files = await filesIn(path.join(testRunner.LEFTOVERS, name));
    // One recent file means that test is still going.
    if (files.every((f) => Date.now() - f.changed > LEFT_OVER_AFTER)) tests.push(...files);
  }
  return [...saves.filter((f) => Date.now() - f.changed > LEFT_OVER_AFTER), ...tests];
};

const clearLeftovers = async () => {
  const files = await leftovers();
  const cleared = new Set(files.map((f) => path.relative(testRunner.LEFTOVERS, f.file).split(path.sep)[0]));
  const result = await deleteFiles(files);
  // The folders of those tests, now that they're empty.
  for (const name of (await fs.readdir(testRunner.LEFTOVERS).catch(() => [])).filter((n) => n.startsWith("run-"))) {
    const run = path.join(testRunner.LEFTOVERS, name);
    const info = await fs.stat(run).catch(() => null);
    const old = info && (cleared.has(name) || Date.now() - info.mtimeMs > LEFT_OVER_AFTER);
    if (old && !(await filesIn(run)).length) await fs.rm(run, { recursive: true, force: true }).catch(() => {});
  }
  return result;
};

// ---------- what can be cleared ----------

const settings = [business, payments, notifications];

/** lasting: true for what can't be made again. It is never ticked for the owner. */
const CACHES = {
  photos: {
    title: "Smaller photo copies", unit: "file",
    about: "Resized copies of the photos in the store, so pages load faster. Made again when someone opens a page. Your own photos stay.",
    ...folder(() => filesIn(photoSizes.COPIES)),
  },
  invoices: {
    title: "Printed invoices", unit: "invoice",
    about: "Recent invoice PDFs and the invoice design, kept in memory. Printed again when someone downloads one.",
    look: async () => invoices.printedSize(),
    clear: async () => invoices.clearPrinted(),
  },
  settings: {
    title: "Settings in memory", unit: "group",
    about: "Business, payment and notification settings are read from their files again. Useful after changing a file by hand.",
    look: async () => ({ count: settings.filter((s) => s.isInMemory()).length, bytes: null }),
    clear: async () => {
      const count = settings.filter((s) => s.isInMemory()).length;
      settings.forEach((s) => s.forget());
      return { count, bytes: null };
    },
  },
  leftovers: {
    title: "Leftover temporary files", unit: "file",
    about: "Half-finished saves and test databases that were left behind more than an hour ago.",
    look: async () => sizeOf(await leftovers()),
    clear: clearLeftovers,
  },
  browser: {
    title: "This browser's copies", unit: null,
    about: "Photos and the theme this browser remembers. You stay signed in, and your cart, wishlist and drafts stay.",
    look: async () => ({ count: null, bytes: null }),
    clear: async () => ({ count: null, bytes: null }), // done by the page and a header: see cacheRoutes.js
  },
  tests: {
    title: "API test results", unit: "file", lasting: true,
    about: "What the API Tests page shows. It's empty until you run the tests again.",
    look: async () => sizeOf(await testRunner.resultFiles()),
    clear: async () => {
      if (testRunner.isRunning()) return { count: 0, bytes: 0, problem: "The tests are running. Try again when they've finished." };
      const files = await testRunner.resultFiles();
      testRunner.forgetResults();
      return deleteFiles(files);
    },
  },
  outbox: {
    title: "Saved emails and SMS", unit: "file", lasting: true,
    about: "Messages saved on this computer instead of being sent, including invitation and password links. They can't be brought back.",
    ...folder(() => filesIn(OUTBOX_DIR)),
  },
};

const history = async () => {
  try {
    const list = JSON.parse(await fs.readFile(HISTORY, "utf8"));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};
const overview = async () => ({
  caches: await Promise.all(Object.entries(CACHES).map(async ([key, { title, about, unit, lasting = false, look }]) => ({ key, title, about, unit, lasting, ...(await look()) }))),
  history: await history(),
});

const inTurn = oneAtATime();
/** names: which to clear, from CACHES. */
const clear = async (names) => {
  if (!Array.isArray(names) || !names.length || !names.every((name) => typeof name === "string" && Object.hasOwn(CACHES, name))) {
    throw new AppError("Choose what to clear from the list.", 400);
  }
  return inTurn(async () => {
    const cleared = [];
    for (const key of new Set(names)) {
      const result = await CACHES[key].clear().catch((error) => {
        console.error(`[cache] ${key}:`, error);
        return { count: 0, bytes: 0, problem: "Something went wrong. See the server's log." };
      });
      const problem = result.problem ?? (result.kept ? `${result.kept} couldn't be deleted because they're in use. Try again in a moment.` : null);
      cleared.push({ key, title: CACHES[key].title, count: result.count, bytes: result.bytes, problem });
    }
    const bytes = cleared.reduce((sum, c) => sum + (c.bytes ?? 0), 0);
    const list = [{ at: new Date().toISOString(), titles: cleared.filter((c) => !c.problem).map((c) => c.title), bytes }, ...(await history())];
    await fs.mkdir(DATA, { recursive: true });
    await fs.writeFile(HISTORY, JSON.stringify(list.slice(0, MAX_HISTORY), null, 2))
      .catch((error) => console.error(`[cache] The history wasn't saved: ${error.message}`));
    return { cleared, bytes, ...(await overview()) };
  });
};

module.exports = { overview, clear };

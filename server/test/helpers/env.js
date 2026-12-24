/*
 * Keeps tests away from anything real. Every test file runs in its own process
 * and loads this before any store code. It gets:
 *   - a new, empty database built from prisma/migrations
 *   - its own folders for settings, photos and emails
 *   - no .env: store code looks for it in the current folder, which is moved
 *   - no internet: only this computer can be reached
 */
const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");

const SERVER = path.join(__dirname, "../..");
const TEMP = path.join(SERVER, "test/.tmp");

// Left behind by runs that were stopped halfway.
fs.mkdirSync(TEMP, { recursive: true });
for (const name of fs.readdirSync(TEMP).filter((n) => n.startsWith("run-"))) {
  const folder = path.join(TEMP, name);
  try {
    if (Date.now() - fs.statSync(folder).mtimeMs > 3600000) fs.rmSync(folder, { recursive: true, force: true });
  } catch { /* another test file is deleting it, or it is in use */ }
}

const DIR = fs.mkdtempSync(path.join(TEMP, "run-"));
const DB_FILE = path.join(DIR, "test.db");
const inDir = (name) => path.join(DIR, name);

const buildDatabase = () => {
  const migrations = path.join(SERVER, "prisma/migrations");
  const db = new Database(DB_FILE);
  try {
    // A test database can be made again, so it doesn't need to survive a power cut.
    db.pragma("journal_mode = WAL");
    db.pragma("synchronous = OFF");
    // The list Prisma keeps in a real database: restoring a backup reads it.
    db.exec(`CREATE TABLE "_prisma_migrations" ("id" TEXT PRIMARY KEY NOT NULL, "checksum" TEXT NOT NULL, "finished_at" DATETIME, "migration_name" TEXT NOT NULL, "logs" TEXT,
      "rolled_back_at" DATETIME, "started_at" DATETIME NOT NULL DEFAULT current_timestamp, "applied_steps_count" INTEGER UNSIGNED NOT NULL DEFAULT 0)`);
    for (const name of fs.readdirSync(migrations).filter((n) => /^\d/.test(n)).sort()) {
      db.exec(fs.readFileSync(path.join(migrations, name, "migration.sql"), "utf8"));
      db.prepare("INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name) VALUES (?, 'test', 1, ?)").run(name, name);
    }
  } finally {
    db.close();
  }
};
buildDatabase();

// Settings of the person running the tests must not change the results.
for (const key of Object.keys(process.env)) {
  if (/^(BACKUP_|COMPANY_|SMTP_|DEV_|MAIL_|SMS_|BULK_|RAZORPAY_|PAYMENT_|POSTAL_CODE$|TRUST_PROXY$|DEBUG$|PRISMA_LOG|SERVE_STORE|CLIENT_DIST)/.test(key)) delete process.env[key];
}
Object.assign(process.env, {
  NODE_ENV: "test",
  DATABASE_URL: `file:${DB_FILE}`,
  JWT_SECRET: "test-only-secret-that-signs-nothing-real-0123456789",
  TRACKING_SECRET: "test-only-tracking-secret-0123456789",
  CLIENT_ORIGIN: "http://localhost:3000",
  STORE_URL: "http://store.test",
  APP_URL: "http://api.test/",
  API_PUBLIC_URL: "",
  COMPANY_NAME: "Test Store",
  // Each request says which address it comes from (see app.js), so the
  // sign-in limits can be tested without stopping the other tests.
  TRUST_PROXY: "loopback",
  RATE_LIMIT_PER_MINUTE: "100000",
  WRITE_LIMIT_PER_MINUTE: "100000",
  DATA_DIR: DIR,
  BUSINESS_FILE: inDir("business.json"),
  GOALS_FILE: inDir("goals.json"),
  THEME_FILE: inDir("theme.json"),
  POLICIES_FILE: inDir("policies.json"),
  NOTIFICATION_SETTINGS_FILE: inDir("notifications.json"),
  PAYMENT_SETTINGS_FILE: inDir("payments.json"),
  RETURN_PHOTOS_DIR: inDir("return-photos"),
  MAIL_OUTBOX_DIR: inDir("outbox"),
  // The API Tests page, with a test folder of its own: it must not start these tests again.
  DEV_MODE: "TRUE",
  DEV_TESTS_DIR: inDir("tests"),
  DEV_TEST_RESULTS_FILE: inDir("test-results.json"),
  // Nothing listens here. Tests that need Razorpay or SMS start a stand-in first.
  RAZORPAY_API_URL: "http://127.0.0.1:9/razorpay",
  SMS_API_BASE_URL: "http://127.0.0.1:9/sms",
  PAYMENT_SWEEP_MS: "3600000",
});
fs.mkdirSync(inDir("tests"));
process.chdir(DIR);

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (!["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error(`Tests can't reach the internet: ${url.origin}`);
  return realFetch(input, options);
};

const writeSettings = (name, value) => fs.writeFileSync(inDir(name), JSON.stringify(value));

const cleanUp = async () => {
  process.chdir(SERVER); // Windows can't delete the current folder
  // A program that was just stopped may hold on to it for a moment. If it
  // never lets go, the start of a later run deletes the folder (see above).
  for (let tries = 0; tries < 50; tries += 1) {
    try {
      fs.rmSync(DIR, { recursive: true, force: true });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
};

module.exports = { DIR, DB_FILE, writeSettings, cleanUp };

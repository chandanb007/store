const fs = require("fs/promises");
const path = require("path");
const { createHash, randomUUID } = require("crypto");
const Database = require("better-sqlite3");
const AppError = require("../../utils/appError.js");

/*
 * Putting a backup back. The backup itself is never changed: a copy of it is
 * checked, brought up to date with this version of the store, and then written
 * over the live database in one step. SQLite does that as one transaction, so
 * a power cut leaves either the old database or the new one.
 */
const MIGRATIONS = path.join(__dirname, "../../../prisma/migrations");
const COUNTED = { orders: `"Order"`, accounts: `"User"`, products: `"Product"`, reviews: `"Review"` };
const refuse = (message) => { throw new AppError(message, 400); };
const countAll = (db) => Object.fromEntries(Object.entries(COUNTED).map(([key, table]) => [key, db.prepare(`SELECT count(*) FROM ${table}`).pluck().get()]));

/** Applies the database changes made to the store since the backup. */
const bringUpToDate = async (db) => {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name = '_prisma_migrations'").get()) refuse("This file isn't a backup of this store.");
  const applied = db.prepare("SELECT migration_name AS name, finished_at AS finished FROM _prisma_migrations WHERE rolled_back_at IS NULL").all();
  const known = (await fs.readdir(MIGRATIONS)).filter((name) => /^\d/.test(name)).sort();
  if (applied.some((m) => !known.includes(m.name))) refuse("This backup was made by a newer version of the store, so this one can't use it.");
  if (applied.some((m) => m.finished === null)) refuse("This backup was made in the middle of an update, so it can't be used.");
  const missing = known.filter((name) => !applied.some((m) => m.name === name));
  for (const name of missing) {
    const sql = await fs.readFile(path.join(MIGRATIONS, name, "migration.sql"));
    const startedAt = Date.now();
    db.exec(sql.toString("utf8"));
    // The same note Prisma makes, so it won't apply this one again.
    db.prepare("INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, started_at, applied_steps_count) VALUES (?, ?, ?, ?, ?, 1)")
      .run(randomUUID(), createHash("sha256").update(sql).digest("hex"), Date.now(), name, startedAt);
  }
  return missing.length;
};

/**
 * Makes `part`, a copy of the backup that is ready to go live, and says what
 * that would change. userId: the owner who asks.
 */
const prepare = async (backup, part, live, userId) => {
  await fs.copyFile(backup, part);
  let db;
  try {
    db = new Database(part);
    db.pragma("journal_mode = DELETE");
    if (db.pragma("quick_check", { simple: true }) !== "ok") refuse("This backup is damaged, so it can't be used.");
    db.pragma("foreign_keys = OFF");
    db.pragma("synchronous = OFF"); // only a copy: if the power goes, nothing is lost
    const updates = await bringUpToDate(db);
    if (db.pragma("foreign_key_check").length) refuse("This backup is damaged: some of its records don't belong together.");
    if (!db.prepare(`SELECT 1 FROM "User" WHERE role = 'ADMIN' AND isEnabled = 1`).get()) refuse("Nobody could sign in as the owner after restoring this backup.");

    // Bulk messages that were going out then must not go out a second time.
    db.prepare(`UPDATE "Campaign" SET status = 'PAUSED', pauseReason = 'The store was restored from a backup. Some of these messages may already have been sent.' WHERE status = 'SENDING'`).run();
    db.prepare(`UPDATE "CampaignRecipient" SET status = 'UNSURE', detail = 'The store was restored from a backup.' WHERE status = 'SENDING'`).run();

    db.prepare("ATTACH ? AS live").run(live);
    const lost = Object.fromEntries(Object.entries(COUNTED).map(([key, table]) => [key,
      db.prepare(`SELECT count(*) FROM live.${table} l WHERE NOT EXISTS (SELECT 1 FROM main.${table} b WHERE b.id = l.id AND b.createdAt = l.createdAt)`).pluck().get()]));
    const now = Object.fromEntries(Object.entries(COUNTED).map(([key, table]) => [key, db.prepare(`SELECT count(*) FROM live.${table}`).pluck().get()]));
    const password = (where) => db.prepare(`SELECT password FROM ${where}."User" WHERE id = ? AND isEnabled = 1 AND role = 'ADMIN'`).pluck().get(userId);
    const sameSignIn = password("main") !== undefined && password("main") === password("live");
    db.exec("DETACH live");
    return { backup: countAll(db), now, lost, updates, sameSignIn };
  } catch (error) {
    if (error.code === "SQLITE_NOTADB" || error.code === "SQLITE_CORRUPT") refuse("This file is damaged or isn't a backup.");
    throw error;
  } finally {
    db?.close();
  }
};

/** Writes the database in `file` over the live one, in one transaction. */
const overwrite = async (file, live) => {
  const source = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const until = Date.now() + 15000; // something else may be using it for a moment
    await source.backup(live, {
      progress: () => {
        if (Date.now() > until) throw new Error("the database stayed in use");
        return 0x7fffffff; // all of it in one go
      },
    });
  } finally {
    source.close();
  }
};
const checkLive = (live, expected) => {
  const db = new Database(live, { readonly: true });
  try {
    if (db.pragma("quick_check", { simple: true }) !== "ok") throw new Error("the restored database is damaged");
    if (JSON.stringify(countAll(db)) !== JSON.stringify(expected)) throw new Error("the restored database isn't the same as the backup");
  } finally {
    db.close();
  }
};

/** safety: a backup of the live database, put back if anything goes wrong. */
const goLive = async (part, live, expected, safety) => {
  try {
    await overwrite(part, live);
    checkLive(live, expected);
  } catch (error) {
    console.error("[backup] restore failed, putting the database back:", error);
    await overwrite(safety, live);
    throw new AppError("The backup couldn't be restored. Your store is as it was before.", 500);
  }
};

module.exports = { prepare, goLive };

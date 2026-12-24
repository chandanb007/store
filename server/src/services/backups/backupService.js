const fs = require("fs/promises");
const path = require("path");
const Joi = require("joi");
const Database = require("better-sqlite3");
const AppError = require("../../utils/appError.js");
const oneAtATime = require("../../helpers/oneAtATime.js");
const databaseFile = require("../../helpers/databaseFile.js");
const prisma = require("../../config/prisma.js");
const { whileClosed } = require("../../middleware/maintenance.js");
const { lastSlot, nextSlot } = require("./schedule.js");
const { prepare, goLive } = require("./restore.js");

/*
 * Copies of the whole database, made while the store keeps running: by hand
 * from the Backups page, or by itself at the time the owner chose.
 *
 * A copy is checked before it counts as a backup. Old automatic ones are
 * deleted when there are more than the owner wants to keep; the others stay
 * until the owner deletes them. Photos and saved settings aren't in it.
 */
const DATA = process.env.DATA_DIR || path.join(__dirname, "../../../data");
const FOLDER = process.env.BACKUP_DIR || path.join(DATA, "backups");
const FILE = path.join(DATA, "backup-schedule.json");
const RETRY_AFTER = 10 * 60000;
const PAGES_AT_ONCE = 1000; // about 4 MB, then other requests get their turn

const AUTO = /^store-auto-\d{4}-\d\d-\d\d-\d{6}(-\d+)?\.db$/;
const MANUAL = /^store-manual-\d{4}-\d\d-\d\d-\d{6}(-\d+)?\.db$/;
const SAFETY = /^store-before-restore-\d{4}-\d\d-\d\d-\d{6}(-\d+)?\.db$/;
const kindOf = (name) => (AUTO.test(name) ? "auto" : MANUAL.test(name) ? "manual" : SAFETY.test(name) ? "before-restore" : "other");

// ---------- the schedule ----------

const DEFAULTS = { enabled: false, every: "day", time: "02:00", weekday: 0, day: 1, keep: 14 };
const schema = Joi.object({
  enabled: Joi.boolean().required(),
  every: Joi.string().valid("day", "week", "month").required().messages({ "any.only": "Choose every day, week or month." }),
  time: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required().messages({ "string.pattern.base": "Choose a time.", "string.empty": "Choose a time." }),
  weekday: Joi.number().integer().min(0).max(6).required(),
  day: Joi.number().integer().min(1).max(28).required(),
  keep: Joi.number().integer().min(1).max(365).required().messages({ "*": "Keep between 1 and 365 automatic backups." }),
}).required();

/** { schedule, since: when it was chosen, done: the scheduled time last dealt with, last: how that went } */
let state = null;
const inTurnFile = oneAtATime();
const load = async () => {
  if (state) return state;
  let saved = {};
  try {
    saved = JSON.parse(await fs.readFile(FILE, "utf8"));
  } catch (error) {
    // Not "off": the owner would believe backups are being made.
    if (error.code !== "ENOENT") throw new AppError("The saved backup schedule couldn't be read. Save it again.", 500);
  }
  state ??= { since: 0, done: 0, last: null, ...saved, schedule: { ...DEFAULTS, ...saved.schedule } };
  return state;
};
const save = async (next) => {
  await fs.mkdir(DATA, { recursive: true });
  const temp = `${FILE}.${process.pid}.tmp`;
  await fs.writeFile(temp, JSON.stringify(next, null, 2));
  await fs.rename(temp, FILE);
  state = next;
};
const change = (edit) => inTurnFile(async () => save(edit(await load())));

const setSchedule = async (input) => {
  const { value, error } = schema.validate(input, { stripUnknown: true });
  if (error) throw new AppError(error.details[0].message.replace(/"/g, ""), 400);
  await inTurnFile(async () => {
    const now = await load().catch(() => ({ since: 0, done: 0, last: null, schedule: DEFAULTS }));
    const sameTimes = ["enabled", "every", "time", "weekday", "day"].every((key) => now.schedule[key] === value[key]);
    // A new schedule starts from now: a time that has already passed today isn't made up for.
    await save({ ...now, schedule: value, ...(!sameTimes && { since: Date.now(), done: 0 }) });
  });
  retryAt = 0;
  return overview();
};

// ---------- the files ----------

const list = async () => {
  const names = await fs.readdir(FOLDER, { withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const files = await Promise.all(names.filter((f) => f.isFile() && f.name.endsWith(".db")).map(async ({ name }) => {
    const info = await fs.stat(path.join(FOLDER, name)).catch(() => null);
    return info ? [{ name, kind: kindOf(name), bytes: info.size, madeAt: info.mtime.toISOString() }] : [];
  }));
  return files.flat().sort((a, b) => b.madeAt.localeCompare(a.madeAt) || b.name.localeCompare(a.name));
};
/** The path of a backup that is on the list. Anything else, such as ../dev.db, isn't found. */
const find = async (name) => {
  if (!(await list()).some((b) => b.name === name)) throw new AppError("This backup no longer exists.", 404);
  return path.join(FOLDER, name);
};

const freeName = async (kind) => {
  // Indian time, such as 2026-12-24-023000
  const stamp = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 19).replace("T", "-").replace(/:/g, "");
  const taken = new Set((await list()).map((b) => b.name));
  for (let n = 1; ; n += 1) {
    const name = `store-${kind}-${stamp}${n > 1 ? `-${n}` : ""}.db`;
    if (!taken.has(name)) return name;
  }
};

const copyDatabase = async (target) => {
  const source = new Database(databaseFile(process.env.DATABASE_URL), { readonly: true, fileMustExist: true });
  try {
    await source.backup(target, { progress: () => PAGES_AT_ONCE });
  } finally {
    source.close();
  }
  const copy = new Database(target);
  try {
    copy.pragma("journal_mode = DELETE"); // everything in this one file
    const [result] = copy.pragma("quick_check", { simple: false });
    if (Object.values(result)[0] !== "ok") throw new Error(`the copy is damaged: ${Object.values(result)[0]}`);
  } finally {
    copy.close();
  }
};

const inTurn = oneAtATime();
let working = 0;
/** Runs a job on the backups when the one before it is done. */
const doWork = (job) => {
  working += 1;
  return inTurn(job).finally(() => { working -= 1; });
};
const RESTORING = "restoring.db.part";
const makeNow = async (kind) => {
  await fs.mkdir(FOLDER, { recursive: true });
  // Left by a backup that was cut off. None is being made now, but one may be about to go live.
  for (const name of await fs.readdir(FOLDER)) if ((kind !== "before-restore" || name !== RESTORING) && /\.db\.part(-journal|-wal|-shm)?$/.test(name)) await fs.rm(path.join(FOLDER, name), { force: true });
  const needed = (await fs.stat(databaseFile(process.env.DATABASE_URL))).size;
  const disk = await fs.statfs(FOLDER);
  if (disk.bavail * disk.bsize < needed * 2) throw new AppError("There isn't enough free space on the disk for a backup.", 507);

  const name = await freeName(kind);
  const target = path.join(FOLDER, name);
  const part = `${target}.part`;
  try {
    await copyDatabase(part);
    await fs.chmod(part, 0o600); // it holds customers' details
    await fs.rename(part, target);
  } catch (error) {
    await fs.rm(part, { force: true }).catch(() => {});
    throw error;
  }
  return name;
};
const make = (kind) => doWork(() => makeNow(kind));

const messageOf = (error) => (error instanceof AppError ? error.message : `The backup couldn't be made: ${error.message}`);
const backUpNow = async () => {
  let name;
  try {
    name = await make("manual");
  } catch (error) {
    console.error("[backup]", error);
    throw error instanceof AppError ? error : new AppError("The backup couldn't be made. See the server's log.", 500);
  }
  return { made: name, ...(await overview()) };
};
const remove = async (name) => {
  await inTurn(async () => fs.rm(await find(name)));
  return overview();
};

// ---------- putting one back ----------

/** Runs a job with a copy of the backup that is ready to go live, and what it would change. */
const withPrepared = (name, userId, job) => doWork(async () => {
  const backup = await find(name);
  const part = path.join(FOLDER, RESTORING);
  try {
    return await job(part, await prepare(backup, part, databaseFile(process.env.DATABASE_URL), userId));
  } finally {
    await fs.rm(part, { force: true }).catch(() => {});
  }
});
/** What restoring this backup would change. Changes nothing. */
const checkRestore = (name, userId) => withPrepared(name, userId, async (part, changes) => changes);

const restore = async (name, userId, confirm) => {
  if (confirm !== "RESTORE") throw new AppError("Type RESTORE to confirm.", 400);
  const result = await withPrepared(name, userId, (part, { backup, sameSignIn }) => whileClosed(async () => {
    if (await prisma.campaign.count({ where: { status: "SENDING" } })) throw new AppError("Bulk messages are being sent. Pause them first, under Bulk Messages.", 409);
    // Made while the store is closed, so it has every last order.
    const safety = await makeNow("before-restore");
    await goLive(part, databaseFile(process.env.DATABASE_URL), backup, path.join(FOLDER, safety));
    return { restored: name, safety, sameSignIn };
  }));
  await change((s) => ({ ...s, restored: { at: new Date().toISOString(), name, safety: result.safety } }))
    .catch((error) => console.error(`[backup] the restore wasn't noted: ${error.message}`));
  return { ...result, ...(await overview()) };
};

/** Deletes the oldest automatic backups. Those made by hand are never touched. */
const deleteOld = (keep) => inTurn(async () => {
  for (const old of (await list()).filter((b) => b.kind === "auto").slice(keep)) await fs.rm(path.join(FOLDER, old.name), { force: true });
});

// ---------- by itself ----------

let retryAt = 0;
let checking = false;
/** Makes the automatic backup if its time has come, also one missed while the server was off. */
const runIfDue = async (now = Date.now()) => {
  if (checking) return;
  checking = true;
  try {
    const { schedule, since, done } = await load();
    if (!schedule.enabled || now < retryAt) return;
    const slot = lastSlot(schedule, now);
    // `done` later than now: the computer's clock was wrong once. That mustn't stop new backups.
    if (slot === null || slot < since || (slot <= done && done <= now)) return;
    try {
      const name = await make("auto");
      retryAt = 0;
      await change((s) => ({ ...s, done: slot, last: { at: new Date(now).toISOString(), ok: true, name } }));
    } catch (error) {
      retryAt = now + RETRY_AFTER;
      console.error("[backup] automatic backup failed:", error);
      await change((s) => ({ ...s, last: { at: new Date(now).toISOString(), ok: false, problem: messageOf(error) } }));
      return;
    }
    await deleteOld(schedule.keep);
  } catch (error) {
    console.error("[backup]", error.message);
  } finally {
    checking = false;
  }
};
const startSchedule = () => {
  setInterval(runIfDue, 20000).unref();
  runIfDue();
};

async function overview() {
  let saved;
  let problem = null;
  try {
    saved = await load();
  } catch (error) {
    [saved, problem] = [{ schedule: DEFAULTS, last: null }, error.message];
  }
  const { schedule, last, restored = null } = saved;
  const now = Date.now();
  const next = schedule.enabled ? new Date(nextSlot(schedule, now)).toISOString() : null;
  return { backups: await list(), schedule, last, lastRestore: restored, next, problem, working: working > 0, folder: FOLDER };
}

module.exports = { overview, checkRestore, restore, backUpNow, setSchedule, find, remove, runIfDue, startSchedule };

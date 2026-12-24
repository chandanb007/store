// Backups: a copy that can really be opened, the timer, and who may touch the files.
const { describe, it, before, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");
const { startStore } = require("../helpers/app");
const { DIR } = require("../helpers/env");
const { runIfDue } = require("../../src/services/backups/backupService");
const { lastSlot, nextSlot } = require("../../src/services/backups/schedule");

const URL = "/api/admin/backups";
const FOLDER = path.join(DIR, "backups");
const DAY = 86400000;
let api, prisma, make, owner;
before(async () => {
  ({ api, prisma, make } = await startStore());
  owner = await make.owner();
});
const look = async () => (await api.get(URL, { as: owner })).data;
const backUp = () => api.post(URL, { as: owner });
const plan = (values) => api.request("PUT", `${URL}/schedule`, { as: owner, body: { enabled: true, every: "day", time: "02:00", weekday: 0, day: 1, keep: 14, ...values } });
const put = (name) => { fs.mkdirSync(FOLDER, { recursive: true }); fs.writeFileSync(path.join(FOLDER, name), "x"); };
const empty = () => fs.rmSync(FOLDER, { recursive: true, force: true });

describe("backing up by hand", () => {
  beforeEach(empty);
  it("makes a complete copy that opens by itself", async () => {
    const product = await make.product({ price: 500 });
    const reply = await backUp();
    assert.equal(reply.status, 201);
    assert.match(reply.data.made, /^store-manual-\d{4}-\d\d-\d\d-\d{6}\.db$/);
    assert.deepEqual(reply.data.backups.map((b) => [b.name, b.kind]), [[reply.data.made, "manual"]]);
    assert.deepEqual(fs.readdirSync(FOLDER), [reply.data.made], "nothing else is left behind");

    const copy = new Database(path.join(FOLDER, reply.data.made), { readonly: true });
    const live = new Database(path.join(DIR, "test.db"), { readonly: true });
    const tables = live.prepare("select name from sqlite_master where type='table'").pluck().all();
    for (const table of tables) assert.deepEqual(copy.prepare(`select * from "${table}"`).all(), live.prepare(`select * from "${table}"`).all(), table);
    assert.ok(copy.prepare("select title from Product where id = ?").get(product.id ?? product.productId));
    copy.close(); live.close();
  });
  it("gives each its own name when pressed twice, while orders keep coming", async () => {
    const [a, b] = await Promise.all([backUp(), backUp(), make.customer(), make.customer()]);
    assert.deepEqual([a.status, b.status], [201, 201]);
    assert.notEqual(a.data.made, b.data.made);
    assert.equal((await look()).backups.length, 2);
  });
  it("clears what a cut-off backup left", async () => {
    put("store-auto-2026-01-01-000000.db.part");
    const { data } = await backUp();
    assert.deepEqual(fs.readdirSync(FOLDER), [data.made]);
  });
  it("downloads the whole file, under its own name", async () => {
    const { data } = await backUp();
    const reply = await api.get(`${URL}/${data.made}/download`, { as: owner });
    assert.equal(reply.status, 200);
    assert.ok(reply.bytes.equals(fs.readFileSync(path.join(FOLDER, data.made))));
    assert.match(reply.headers.get("content-disposition"), new RegExp(`filename="?${data.made}"?`));
    assert.match(reply.headers.get("cache-control"), /no-store/);
  });
  it("deletes only the chosen one", async () => {
    put("keep.db");
    const { data } = await backUp();
    const reply = await api.request("DELETE", `${URL}/${data.made}`, { as: owner });
    assert.deepEqual(reply.data.backups.map((b) => [b.name, b.kind]), [["keep.db", "other"]]);
    assert.equal((await api.request("DELETE", `${URL}/${data.made}`, { as: owner })).status, 404);
  });
  it("reaches no file outside the backups", async () => {
    put("notes.txt");
    fs.writeFileSync(path.join(DIR, "secret.db"), "x");
    for (const name of ["../secret.db", "..\\secret.db", "../test.db", "notes.txt", path.join(DIR, "test.db"), "%00", "."]) {
      const url = `${URL}/${encodeURIComponent(name).replace(/^\.$/, "%2E")}`;
      assert.equal((await api.get(`${url}/download`, { as: owner })).status, 404, name);
      assert.equal((await api.request("DELETE", url, { as: owner })).status, 404, name);
    }
    for (const name of ["secret.db", "test.db", "backups/notes.txt"]) assert.ok(fs.existsSync(path.join(DIR, name)));
  });
});

describe("putting a backup back", () => {
  beforeEach(empty);
  const check = (name) => api.get(`${URL}/${name}/check`, { as: owner });
  const restore = (name, confirm = "RESTORE") => api.post(`${URL}/${name}/restore`, { as: owner, body: { confirm } });
  const open = (name) => new Database(path.join(FOLDER, name));
  const people = () => prisma.user.count();
  /** Changes a backup, as if it had been made like that. */
  const alter = (name, sql) => { const db = open(name); db.pragma("foreign_keys = OFF"); db.exec(sql); db.close(); };

  it("says what would be lost, and changes nothing yet", async () => {
    const { made } = (await backUp()).data;
    const order = await make.order();
    const before = await people();
    const { data } = await check(made);
    assert.equal(data.lost.orders, 1);
    assert.equal(data.now.orders - data.backup.orders, 1);
    assert.equal(data.sameSignIn, true);
    assert.equal(data.updates, 0);
    assert.equal(await people(), before);
    assert.ok(await prisma.order.findUnique({ where: { id: order.id } }));
    assert.deepEqual(fs.readdirSync(FOLDER), [made]);
  });
  it("goes back to the backup, and can come back again", async () => {
    const kept = await make.order();
    const { made } = (await backUp()).data;
    const later = await make.order();
    await prisma.order.update({ where: { id: kept.id }, data: { fullName: "Changed later" } });
    const original = fs.readFileSync(path.join(FOLDER, made));

    const reply = await restore(made);
    assert.equal(reply.status, 200, reply.message);
    assert.match(reply.data.safety, /^store-before-restore-/);
    assert.equal(reply.data.lastRestore.name, made);
    assert.equal(await prisma.order.findUnique({ where: { id: later.id } }), null);
    assert.notEqual((await prisma.order.findUnique({ where: { id: kept.id } })).fullName, "Changed later");
    assert.equal((await api.get("/api/product")).status, 200, "the store is open again");
    assert.ok((await make.order()).id, "and takes orders");
    assert.ok(fs.readFileSync(path.join(FOLDER, made)).equals(original), "the backup itself is unchanged");

    assert.equal((await restore(reply.data.safety)).status, 200);
    assert.ok(await prisma.order.findUnique({ where: { id: later.id } }), "back where it was");
    assert.equal((await prisma.order.findUnique({ where: { id: kept.id } })).fullName, "Changed later");
  });
  it("needs RESTORE typed", async () => {
    const { made } = (await backUp()).data;
    for (const word of ["", "yes", null, { a: 1 }]) assert.equal((await restore(made, word)).status, 400);
    assert.deepEqual(fs.readdirSync(FOLDER), [made]);
  });
  it("brings an older backup up to date", async () => {
    // Only the migrations of the first months, with one owner in it.
    const migrations = path.join(__dirname, "../../prisma/migrations");
    const [first, ...rest] = fs.readdirSync(migrations).filter((n) => /^\d/.test(n)).sort();
    const old = rest.filter((n) => n < "20261222");
    fs.mkdirSync(FOLDER, { recursive: true });
    const db = open("old.db");
    db.exec("CREATE TABLE _prisma_migrations (id TEXT PRIMARY KEY NOT NULL, checksum TEXT NOT NULL, finished_at DATETIME, migration_name TEXT NOT NULL, logs TEXT, rolled_back_at DATETIME, started_at DATETIME NOT NULL DEFAULT current_timestamp, applied_steps_count INTEGER UNSIGNED NOT NULL DEFAULT 0)");
    for (const name of [first, ...old]) {
      db.exec(fs.readFileSync(path.join(migrations, name, "migration.sql"), "utf8"));
      db.prepare("INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name) VALUES (?, 'x', 1, ?)").run(name, name);
    }
    const person = await prisma.user.findUnique({ where: { id: owner.id } });
    db.prepare(`INSERT INTO "User" (id, firstName, lastName, email, mobile, password, role, isEnabled, createdAt, updatedAt) VALUES (?, 'Old', 'Owner', ?, '9', ?, 'ADMIN', 1, 1, 1)`).run(owner.id, person.email, person.password);
    db.close();
    const { made } = (await backUp()).data;

    assert.ok((await check("old.db")).data.updates > 0);
    assert.equal((await restore("old.db")).status, 200);
    assert.equal(await people(), 1);
    assert.equal(await prisma.campaign.count(), 0, "a table the old one didn't have");
    assert.equal((await api.get("/api/admin/returns", { as: owner })).status, 200);
    assert.equal((await restore(made)).status, 200);
  });
  it("refuses a file it can't use, and leaves the store alone", async () => {
    const { made } = (await backUp()).data;
    const copy = (name, sql) => { fs.copyFileSync(path.join(FOLDER, made), path.join(FOLDER, name)); alter(name, sql); };
    put("junk.db");
    fs.writeFileSync(path.join(FOLDER, "text.db"), "not a database ".repeat(500));
    new Database(path.join(FOLDER, "other.db")).exec("CREATE TABLE a (b)").close();
    copy("newer.db", "INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, started_at) VALUES ('n', 'x', 1, '20990101000000_future', 1)");
    copy("noowner.db", `UPDATE "User" SET role = 'CUSTOMER'`);
    const whole = fs.readFileSync(path.join(FOLDER, made));
    fs.writeFileSync(path.join(FOLDER, "broken.db"), Buffer.concat([whole.subarray(0, 8192), Buffer.alloc(whole.length - 8192, 7)]));
    const before = await people();
    for (const [name, message] of [["junk.db", /backup/], ["text.db", /damaged/], ["other.db", /isn't a backup of this store/], ["newer.db", /newer version/], ["noowner.db", /owner/], ["broken.db", /damaged/]]) {
      const reply = await restore(name);
      assert.equal(reply.status, 400, `${name}: ${reply.message}`);
      assert.match(reply.message, message);
    }
    assert.equal((await restore("gone.db")).status, 404);
    assert.equal(await people(), before);
    assert.deepEqual(fs.readdirSync(FOLDER).filter((n) => /restor|part/.test(n)), [], "no leftovers");
  });
  it("never sends bulk messages twice", async () => {
    const campaign = await prisma.campaign.create({ data: { name: "Sale", channel: "EMAIL", message: "Hi", audience: "{}", status: "PAUSED" } });
    const { made } = (await backUp()).data;
    alter(made, `UPDATE "Campaign" SET status = 'SENDING'`);
    await prisma.campaign.update({ where: { id: campaign.id }, data: { status: "SENDING" } });
    assert.equal((await restore(made)).status, 409, "while some are going out");
    await prisma.campaign.update({ where: { id: campaign.id }, data: { status: "COMPLETED" } });
    assert.equal((await restore(made)).status, 200);
    const now = await prisma.campaign.findUnique({ where: { id: campaign.id } });
    assert.equal(now.status, "PAUSED");
    assert.match(now.pauseReason, /restored from a backup/);
  });
  it("tells the owner when that means signing in again", async () => {
    const { made } = (await backUp()).data;
    alter(made, `UPDATE "User" SET password = 'another' WHERE id = ${owner.id}`);
    assert.equal((await check(made)).data.sameSignIn, false);
  });
  it("puts the store back when it goes wrong halfway, also while it's in use", async () => {
    const { goLive } = require("../../src/services/backups/restore");
    const part = path.join(DIR, "part.db");
    const { made } = (await backUp()).data;
    fs.copyFileSync(path.join(FOLDER, made), part);
    const db = new Database(part); db.exec(`DELETE FROM "Review"; UPDATE "User" SET firstName = 'Wrong'`); db.close();
    let busy = true;
    const reading = (async () => { while (busy) { await prisma.user.count(); await new Promise(setImmediate); } })();
    await assert.rejects(goLive(part, path.join(DIR, "test.db"), { orders: -1 }, path.join(FOLDER, made)), /as it was before/);
    busy = false;
    await reading;
    assert.equal(await prisma.user.count({ where: { firstName: "Wrong" } }), 0);
    assert.ok(await make.customer());
  });
  it("closes the store meanwhile, and lets running requests finish first", async () => {
    const { gate, whileClosed } = require("../../src/middleware/maintenance");
    const { EventEmitter } = require("events");
    const visit = () => {
      const res = Object.assign(new EventEmitter(), { setHeader() {}, status(code) { this.code = code; return this; }, json() {} });
      let let_in = false;
      gate({}, res, () => { let_in = true; });
      return { res, let_in };
    };
    const [restorer, shopper] = [visit(), visit()];
    let done = false;
    const job = whileClosed(async () => { done = true; });
    const late = visit();
    assert.deepEqual([late.let_in, late.res.code], [false, 503]);
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(done, false, "the shopper's order isn't saved yet");
    shopper.res.emit("close");
    await job;
    assert.equal(done, true);
    const next = visit();
    assert.equal(next.let_in, true);
    await assert.rejects(whileClosed(async () => {}, 60), /busy/);
    assert.equal(visit().let_in, true, "open again after giving up");
    [restorer, next].forEach((v) => v.res.emit("close"));
  });
});

describe("the times", () => {
  const at = (text) => Date.parse(`${text}+05:30`);
  const show = (ms) => new Date(ms + 5.5 * 3600000).toISOString().slice(0, 16);
  const both = (schedule, now) => [show(lastSlot(schedule, at(now))), show(nextSlot(schedule, at(now)))];
  it("every day, in Indian time", () => {
    const daily = { every: "day", time: "02:00" };
    assert.deepEqual(both(daily, "2026-12-24T01:59:59"), ["2026-12-23T02:00", "2026-12-24T02:00"]);
    assert.deepEqual(both(daily, "2026-12-24T02:00:00"), ["2026-12-24T02:00", "2026-12-25T02:00"]);
    assert.deepEqual(both({ every: "day", time: "23:30" }, "2026-12-31T23:45:00"), ["2026-12-31T23:30", "2027-01-01T23:30"]);
  });
  it("every week and every month", () => {
    const sunday = { every: "week", time: "09:15", weekday: 0 };
    assert.deepEqual(both(sunday, "2026-12-27T09:00:00"), ["2026-12-20T09:15", "2026-12-27T09:15"]);
    const monthly = { every: "month", time: "00:05", day: 28 };
    assert.deepEqual(both(monthly, "2027-03-01T10:00:00"), ["2027-02-28T00:05", "2027-03-28T00:05"]);
    assert.deepEqual(both({ ...monthly, day: 1 }, "2027-01-31T10:00:00"), ["2027-01-01T00:05", "2027-02-01T00:05"]);
  });
});

describe("backing up by itself", () => {
  beforeEach(empty);
  const autos = async () => (await look()).backups.filter((b) => b.kind === "auto").length;

  it("is off until the owner turns it on", async () => {
    const { schedule, next } = await look();
    assert.deepEqual([schedule.enabled, next], [false, null]);
    await runIfDue(Date.now() + 40 * DAY);
    assert.equal(await autos(), 0);
  });
  it("runs once when its time comes, and says how it went", async () => {
    const { data } = await plan();
    const next = Date.parse(data.next);
    await runIfDue(next - 1000);
    assert.equal(await autos(), 0, "too early, and a time before it was turned on isn't made up for");
    await runIfDue(next);
    await runIfDue(next + 20000);
    await runIfDue(next + DAY - 1000);
    assert.equal(await autos(), 1);
    const { last } = await look();
    assert.equal(last.ok, true);
    await runIfDue(next + DAY);
    assert.equal(await autos(), 2);
    await runIfDue(next + 5 * DAY); // the server was off for days: one is enough
    await runIfDue(next + 5 * DAY + 20000);
    assert.equal(await autos(), 3);
  });
  it("keeps as many as asked, and never deletes the others", async () => {
    for (let d = 10; d < 15; d += 1) put(`store-auto-2026-01-${d}-020000.db`);
    for (let d = 10; d < 15; d += 1) fs.utimesSync(path.join(FOLDER, `store-auto-2026-01-${d}-020000.db`), new Date(2026, 0, d), new Date(2026, 0, d));
    put("store-manual-2025-01-01-020000.db"); put("dev-before-returns.db");
    const { data } = await plan({ keep: 2, time: "03:00" });
    await runIfDue(Date.parse(data.next));
    const names = (await look()).backups.map((b) => b.name);
    assert.equal(names.length, 4);
    for (const name of ["store-auto-2026-01-14-020000.db", "store-manual-2025-01-01-020000.db", "dev-before-returns.db"]) assert.ok(names.includes(name), name);
  });
  it("reports a failure, and tries again after ten minutes", async () => {
    const next = Date.parse((await plan({ time: "04:00" })).data.next);
    fs.writeFileSync(FOLDER, "a file where the folder should be");
    await runIfDue(next);
    fs.rmSync(FOLDER);
    const { last } = await look();
    assert.equal(last.ok, false);
    assert.match(last.problem, /couldn't be made/);
    await runIfDue(next + 60000);
    assert.equal(await autos(), 0);
    await runIfDue(next + 11 * 60000);
    assert.equal(await autos(), 1);
    assert.equal((await look()).last.ok, true);
  });
  it("isn't stopped by a clock that was once wrong", async () => {
    const next = Date.parse((await plan({ time: "06:00" })).data.next);
    await runIfDue(next + 365 * DAY);
    await runIfDue(next + DAY);
    await runIfDue(next + DAY + 20000);
    assert.equal(await autos(), 2);
  });
  it("can be turned off again", async () => {
    const next = Date.parse((await plan({ time: "05:00" })).data.next);
    assert.equal((await plan({ time: "05:00", enabled: false })).data.next, null);
    await runIfDue(next + DAY);
    assert.equal(await autos(), 0);
  });
  it("saves the schedule, and refuses one that makes no sense", async () => {
    const saved = { enabled: true, every: "week", time: "22:45", weekday: 3, day: 5, keep: 30 };
    await plan(saved);
    assert.deepEqual((await look()).schedule, saved);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(DIR, "backup-schedule.json"), "utf8")).schedule, saved);
    for (const bad of [{ time: "24:00" }, { time: "" }, { every: "hour" }, { weekday: 7 }, { day: 31 }, { keep: 0 }, { keep: 1.5 }, { enabled: "maybe" }]) {
      assert.equal((await plan(bad)).status, 400, JSON.stringify(bad));
    }
    assert.deepEqual((await look()).schedule, saved);
  });
});

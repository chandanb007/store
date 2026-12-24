// The API Tests page. It gets a small test folder of its own (DEV_TESTS_DIR in helpers/env.js).
const { describe, it, before, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { startStore, until } = require("../helpers/app");

const TESTS = process.env.DEV_TESTS_DIR;
const HEAD = `const { describe, it } = require("node:test"); const assert = require("node:assert/strict");\n`;
const FILES = {
  "api/good.test.js": `${HEAD}describe("sums", () => { it("adds", () => {}); it.skip("later", () => {}); });`,
  "api/bad.test.js": `${HEAD}describe("sums", () => { describe("big ones", () => { it("adds", () => assert.equal(1, 2, "one isn't two")); }); it("still runs", () => {}); });`,
  "unit/broken.test.js": `throw new Error("broken before it began");`,
  "unit/slow.test.js": `${HEAD}it("waits", () => new Promise((done) => setTimeout(done, 60000)));`,
  "unit/secrets.test.js": `${HEAD}it("sees none of the store's settings", () => assert.deepEqual(Object.keys(process.env).filter((k) => /JWT|DATABASE|DEV_|SMTP|MAIL/.test(k)), []));`,
  ".tmp/run-1/left.test.js": `throw new Error("not a test");`,
  "helper.js": `throw new Error("not a test");`,
};
let api, owner;
before(async () => {
  let make;
  ({ api, make } = await startStore());
  owner = await make.owner();
  for (const [name, text] of Object.entries(FILES)) {
    fs.mkdirSync(path.dirname(path.join(TESTS, name)), { recursive: true });
    fs.writeFileSync(path.join(TESTS, name), text);
  }
});

const look = async () => (await api.get("/api/admin/tests", { as: owner })).data;
const run = (files) => api.post("/api/admin/tests/run", { as: owner, body: { files } });
const finished = async () => {
  await until(async () => !(await look()).running);
  const data = await look();
  return { ...data, of: (id) => data.files.find((f) => f.id === id).result };
};

describe("developer mode", () => {
  const before = { DEV_MODE: process.env.DEV_MODE, NODE_ENV: process.env.NODE_ENV };
  afterEach(() => {
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  const enabled = async () => (await api.get("/api/admin/tests/enabled", { as: owner })).data.enabled;

  it("is on only for DEV_MODE=TRUE", async () => {
    assert.equal(await enabled(), true);
    for (const value of ["FALSE", "", "1"]) {
      process.env.DEV_MODE = value;
      assert.equal(await enabled(), false);
    }
    delete process.env.DEV_MODE;
    assert.equal(await enabled(), false);
  });
  it("is never on in production", async () => {
    process.env.NODE_ENV = "production";
    assert.equal(await enabled(), false);
  });
  it("runs nothing when it's off", async () => {
    process.env.DEV_MODE = "FALSE";
    assert.equal((await api.get("/api/admin/tests", { as: owner })).status, 404);
    assert.equal((await run()).status, 404);
    assert.equal((await api.post("/api/admin/tests/stop", { as: owner })).status, 404);
    process.env.DEV_MODE = "TRUE";
    assert.equal((await look()).run, null);
  });
});

describe("endpoints without tests", () => {
  const NOTES = path.join(TESTS, ".tmp/endpoints");
  const note = (name, used, routes = ["GET /a", "GET /b", "POST /b"]) => {
    fs.mkdirSync(NOTES, { recursive: true });
    fs.writeFileSync(path.join(NOTES, `${name}.test.js.json`), JSON.stringify({ routes, used }));
  };
  const check = async () => (await look()).endpoints;
  it("aren't known until every file has been run", async () => {
    assert.equal(await check(), null);
    note("good", ["GET /a"]);
    assert.equal(await check(), null, "bad.test.js hasn't been run");
  });
  it("are the ones no test got an answer from", async () => {
    note("bad", ["POST /b", "GET /gone"]);
    assert.deepEqual(await check(), { total: 3, untested: ["GET /b"] });
    note("bad", ["GET /b", "POST /b"]);
    assert.deepEqual(await check(), { total: 3, untested: [] });
  });
  it("include new ones, and don't count the check of who may use what", async () => {
    const old = new Date(Date.now() - 60000);
    for (const name of ["good", "bad"]) fs.utimesSync(path.join(NOTES, `${name}.test.js.json`), old, old);
    const file = path.join(TESTS, "api/access.test.js");
    fs.writeFileSync(file, "");
    note("access", ["GET /new"], ["GET /a", "GET /b", "POST /b", "GET /new"]);
    assert.deepEqual(await check(), { total: 4, untested: ["GET /new"] });
    fs.rmSync(file);
  });
  it("ignore the notes of a file that was deleted", async () => {
    note("deleted", ["GET /b", "POST /b"]);
    note("bad", []);
    assert.deepEqual((await check()).untested, ["GET /b", "POST /b"]);
    fs.rmSync(NOTES, { recursive: true });
  });
});

describe("running tests", () => {
  beforeEach(async () => assert.equal((await look()).running, false));

  it("lists the test files only", async () => {
    assert.deepEqual((await look()).files.map((f) => [f.id, f.kind, f.result]), [
      ["api/bad.test.js", "api", null], ["api/good.test.js", "api", null],
      ["unit/broken.test.js", "calculations", null], ["unit/secrets.test.js", "calculations", null], ["unit/slow.test.js", "calculations", null],
    ]);
  });
  it("refuses anything that isn't on the list", async () => {
    for (const files of [["helper.js"], ["../src/server.js"], ["api/good.test.js", "--eval"], [], "api/good.test.js", [null]]) {
      assert.equal((await run(files)).status, 400, JSON.stringify(files));
    }
  });
  it("shows what passed, failed and broke", async () => {
    const reply = await run(["api/good.test.js", "api/bad.test.js", "unit/broken.test.js", "unit/secrets.test.js"]);
    assert.equal(reply.status, 202);
    assert.equal(reply.data.running, true);
    const done = await finished();
    assert.equal(done.run.status, "failed");

    const good = done.of("api/good.test.js");
    assert.equal(good.status, "passed");
    assert.deepEqual(good.tests.map((t) => [t.group, t.name, t.status]), [[["sums"], "adds", "passed"], [["sums"], "later", "skipped"]]);

    const bad = done.of("api/bad.test.js");
    assert.equal(bad.status, "failed");
    assert.deepEqual(bad.tests.map((t) => [t.group, t.name, t.status]), [[["sums", "big ones"], "adds", "failed"], [["sums"], "still runs", "passed"]]);
    assert.match(bad.tests[0].error, /one isn't two/);
    assert.match(bad.tests[0].stack, /bad\.test\.js/);

    const broken = done.of("unit/broken.test.js");
    assert.equal(broken.status, "failed");
    assert.match(broken.output, /broken before it began/);
    assert.equal(done.of("unit/secrets.test.js").status, "passed", JSON.stringify(done.of("unit/secrets.test.js")));
    assert.equal(done.of("unit/slow.test.js"), null);
  });
  it("runs one alone and keeps the other results", async () => {
    await run(["api/good.test.js"]);
    const done = await finished();
    assert.equal(done.run.status, "passed");
    assert.equal(done.of("api/good.test.js").tests.length, 2);
    assert.equal(done.of("api/bad.test.js").status, "failed");
    assert.equal(JSON.parse(fs.readFileSync(process.env.DEV_TEST_RESULTS_FILE, "utf8")).run.status, "passed");
  });
  it("runs once at a time, and can be stopped", async () => {
    assert.equal((await run(["unit/slow.test.js"])).status, 202);
    assert.equal((await run(["api/good.test.js"])).status, 409);
    await until(async () => (await look()).files.find((f) => f.id === "unit/slow.test.js").result.status === "running");
    assert.equal((await api.post("/api/admin/tests/stop", { as: owner })).status, 200);
    const done = await finished();
    assert.equal(done.run.status, "stopped");
    assert.equal(done.of("unit/slow.test.js").status, "stopped");
    assert.equal((await api.post("/api/admin/tests/stop", { as: owner })).status, 409);
  });
});

// The Clear Cache page: what goes, and above all what stays.
const { describe, it, before, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { startStore, until } = require("../helpers/app");
const { DIR, writeSettings } = require("../helpers/env");
const { generateInvoice, printedSize } = require("../../src/helpers/invoice/invoiceGenerator");

const URL = "/api/admin/cache";
const at = (name) => path.join(DIR, name);
const HOURS = 3600000;
/** A file of so many bytes, last changed so many hours ago. */
const put = (name, bytes = 10, hoursAgo = 0) => {
  fs.mkdirSync(path.dirname(at(name)), { recursive: true });
  fs.writeFileSync(at(name), "x".repeat(bytes));
  const then = new Date(Date.now() - hoursAgo * HOURS);
  fs.utimesSync(at(name), then, then);
};
const exists = (name) => fs.existsSync(at(name));

let api, make, owner;
before(async () => {
  ({ api, make } = await startStore());
  owner = await make.owner();
});
const look = async () => Object.fromEntries((await api.get(URL, { as: owner })).data.caches.map((c) => [c.key, c]));
const clear = (...caches) => api.post(`${URL}/clear`, { as: owner, body: { caches } });

describe("clearing the cache", () => {
  it("lists what can be cleared, and marks what can't be made again", async () => {
    const caches = await look();
    assert.deepEqual(Object.keys(caches), ["photos", "invoices", "settings", "leftovers", "browser", "tests", "outbox"]);
    assert.deepEqual(Object.values(caches).filter((c) => c.lasting).map((c) => c.key), ["tests", "outbox"]);
  });

  it("deletes the smaller photos and nothing else", async () => {
    const real = ["uploads/products/2026/12/photo.png", "return-photos/1.jpg", "backups/store.db", "goals.json", "theme.json"];
    real.forEach((name) => put(name, 10, 5));
    put("photos/240/products/2026/12/photo.png.webp", 100);
    put("photos/800/products/2026/12/photo.png.webp", 200);
    put("outbox/mail.html", 30);
    assert.deepEqual([(await look()).photos.count, (await look()).photos.bytes], [2, 300]);

    const reply = await clear("photos");
    assert.equal(reply.status, 200);
    assert.deepEqual(reply.data.cleared, [{ key: "photos", title: "Smaller photo copies", count: 2, bytes: 300, problem: null }]);
    assert.equal(reply.data.caches.find((c) => c.key === "photos").count, 0);
    for (const name of [...real, "outbox/mail.html", "test.db"]) assert.ok(exists(name), `${name} was deleted`);
  });

  it("clears everything at once and still keeps the store's own files", async () => {
    put("photos/240/a.webp", 5);
    put("outbox/mail.html", 30);
    const before = await api.get("/api/product");
    const reply = await clear(...Object.keys(await look()));
    assert.deepEqual(reply.data.cleared.filter((c) => c.problem), []);
    assert.ok(!exists("outbox/mail.html") && !exists("photos/240/a.webp"));
    for (const name of ["uploads/products/2026/12/photo.png", "return-photos/1.jpg", "backups/store.db", "goals.json", "theme.json", "test.db"]) assert.ok(exists(name), `${name} was deleted`);
    assert.deepEqual((await api.get("/api/product")).body, before.body);
    fs.rmSync(at("goals.json")); fs.rmSync(at("theme.json"));
  });

  it("doesn't follow links out of the folder", async () => {
    put("elsewhere/keep.txt");
    fs.mkdirSync(at("photos/240"), { recursive: true });
    fs.symlinkSync(at("elsewhere"), at("photos/240/link"), "junction");
    assert.equal((await look()).photos.count, 0);
    await clear("photos");
    assert.ok(exists("elsewhere/keep.txt"));
    fs.rmSync(at("photos"), { recursive: true });
  });

  it("deletes only leftovers that nothing is using any more", async () => {
    put("goals.json.123.tmp", 10, 2);
    put("theme.json.123.tmp", 10, 0); // being saved right now
    put("notes.tmp", 10, 2); // not one of the store's
    put("tests/.tmp/run-old/test.db", 20, 2);
    put("tests/.tmp/run-busy/old.db", 20, 2);
    put("tests/.tmp/run-busy/test.db", 20, 0);
    const { count, bytes } = (await look()).leftovers;
    assert.deepEqual([count, bytes], [2, 30]);
    await clear("leftovers");
    assert.deepEqual(["goals.json.123.tmp", "theme.json.123.tmp", "notes.tmp", "tests/.tmp/run-old", "tests/.tmp/run-busy/old.db", "tests/.tmp/run-busy/test.db"].map(exists), [false, true, true, false, true, true]);
  });

  it("forgets printed invoices, which can be printed again", async () => {
    const order = {
      id: 1, orderNumber: "ORD1", invoiceNumber: "INV1", status: "DELIVERED", createdAt: new Date(), invoicedAt: new Date(), items: [], user: { name: "A", email: "a@example.com" },
      subTotal: 0, discount: 0, shippingCost: 0, tax: 0, total: 0, payments: [], addresses: [],
    };
    const pdf = await generateInvoice(order);
    assert.equal(printedSize().count, 1);
    assert.equal((await look()).invoices.bytes, pdf.length);
    await clear("invoices");
    assert.equal(printedSize().count, 0);
    assert.ok((await generateInvoice(order)).length > 1000);
  });

  it("reads the settings from their files again", async () => {
    const name = async () => (await api.get("/api/admin/business", { as: owner })).data.details.name;
    writeSettings("business.json", { name: "Before" });
    await clear("settings");
    assert.equal(await name(), "Before");
    writeSettings("business.json", { name: "Changed by hand" });
    assert.equal(await name(), "Before");
    await clear("settings");
    assert.equal(await name(), "Changed by hand");
    assert.ok((await look()).settings.count >= 1);
  });

  it("tells the browser to forget its copies only when asked", async () => {
    assert.equal((await clear("browser")).headers.get("clear-site-data"), '"cache"');
    assert.equal((await clear("photos")).headers.get("clear-site-data"), null);
  });

  it("allows credentials for this address only, from the store only", async () => {
    const allowed = async (url, origin) => {
      const { headers } = await api.request("OPTIONS", url, { headers: { Origin: origin, "Access-Control-Request-Method": "POST" } });
      return [headers.get("access-control-allow-origin"), headers.get("access-control-allow-credentials")];
    };
    assert.deepEqual(await allowed(`${URL}/clear`, "http://localhost:3000"), ["http://localhost:3000", "true"]);
    assert.equal((await allowed(`${URL}/clear`, "http://evil.test"))[0], null);
    assert.equal((await allowed("/api/cart", "http://localhost:3000"))[1], null);
  });

  it("remembers the last five times", async () => {
    for (let i = 0; i < 6; i += 1) await clear("photos");
    await clear("invoices", "invoices");
    const { history } = (await api.get(URL, { as: owner })).data;
    assert.equal(history.length, 5);
    assert.deepEqual(history[0].titles, ["Printed invoices"]);
  });

  it("refuses anything that isn't on the list, and clears nothing then", async () => {
    put("photos/240/a.webp");
    for (const caches of [undefined, [], "photos", [null], ["photos", "../uploads"], ["constructor"], ["__proto__"], [["photos"]]]) {
      assert.equal((await api.post(`${URL}/clear`, { as: owner, body: { caches } })).status, 400, JSON.stringify(caches));
    }
    assert.ok(exists("photos/240/a.webp"));
  });
});

describe("the test results", () => {
  const TESTS = "/api/admin/tests";
  const tests = async () => (await api.get(TESTS, { as: owner })).data;
  it("stay while tests are running, and go afterwards", async () => {
    put("tests/api/slow.test.js");
    fs.writeFileSync(at("tests/api/slow.test.js"), `require("node:test").it("waits", () => new Promise((done) => setTimeout(done, 60000)));`);
    await api.post(`${TESTS}/run`, { as: owner, body: {} });
    const [result] = (await clear("tests")).data.cleared;
    assert.match(result.problem, /are running/);
    assert.ok((await tests()).run);
    await api.post(`${TESTS}/stop`, { as: owner });
    await until(async () => !(await tests()).running);
    assert.equal((await clear("tests")).data.cleared[0].problem, null);
    assert.equal((await tests()).run, null);
    assert.ok(exists("tests/api/slow.test.js"), "the tests themselves stay");
  });
});

describe("developer mode", () => {
  afterEach(() => { process.env.DEV_MODE = "TRUE"; process.env.NODE_ENV = "test"; });
  it("off, or in production, clears nothing", async () => {
    put("photos/240/a.webp");
    for (const [name, value] of [["DEV_MODE", "FALSE"], ["NODE_ENV", "production"]]) {
      process.env[name] = value;
      assert.equal((await api.get(URL, { as: owner })).status, 404);
      assert.equal((await clear("photos")).status, 404);
      process.env.DEV_MODE = "TRUE"; process.env.NODE_ENV = "test";
    }
    assert.ok(exists("photos/240/a.webp"));
  });
});

const { describe, it, before, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");

describe("/api/addresses", () => {
  let api;
  let prisma;
  let make;
  let shopper;
  before(async () => { ({ api, prisma, make } = await startStore()); });
  beforeEach(async () => { shopper = await make.customer(); });

  const add = (values, as = shopper) => api.post("/api/addresses", { as, body: make.addressFields(values) });
  const list = async (as = shopper) => (await api.get("/api/addresses", { as })).data;
  const defaults = async () => (await list()).filter((a) => a.isDefault).map((a) => a.id);

  it("saves an address, with sensible values for what is left out", async () => {
    const reply = await add({ lastName: undefined, city: "  Pune " });
    assert.equal(Math.floor(reply.status / 100), 2);
    const [saved] = await list();
    assert.deepEqual([saved.city, saved.country, saved.type, saved.userId], ["Pune", "India", "HOME", shopper.id]);
  });
  it("makes the first one the default, and keeps exactly one default", async () => {
    await add();
    const [first] = await list();
    assert.equal(first.isDefault, true);
    await add({ city: "Nashik" });
    assert.deepEqual(await defaults(), [first.id]);
    await add({ city: "Mumbai", isDefault: true });
    const [top] = await list();
    assert.equal(top.city, "Mumbai", "the default comes first");
    assert.deepEqual(await defaults(), [top.id]);
  });
  it("allows 5 addresses", async () => {
    for (let i = 0; i < 5; i += 1) await add();
    const reply = await add();
    assert.equal(reply.status, 400);
    assert.match(reply.message, /up to 5/);
    assert.equal((await list()).length, 5);
  });
  it("explains what is wrong with the form", async () => {
    const cases = [[{ mobile: "1234567890" }, /10-digit Indian/], [{ postalCode: "011001" }, /6 digits/], [{ firstName: "" }, /First name/], [{ city: undefined }, /City/], [{ type: "BOAT" }, /Address type/]];
    for (const [change, message] of cases) {
      const reply = await add(change);
      assert.equal(reply.status, 400);
      assert.match(reply.message, message);
    }
    assert.equal((await add({ userId: 1 })).status, 400, "can't be saved for someone else");
  });
  it("PUT changes only what was sent", async () => {
    await add();
    const [{ id }] = await list();
    assert.equal((await api.put(`/api/addresses/${id}`, { as: shopper, body: { city: "Thane" } })).status, 200);
    const [saved] = await list();
    assert.deepEqual([saved.city, saved.address1, saved.isDefault], ["Thane", "12 Lake Road", true]);
  });
  it("PUT moves the default, and can't leave none", async () => {
    await add();
    await add({ city: "Nashik" });
    const [first, second] = await list();
    await api.put(`/api/addresses/${second.id}`, { as: shopper, body: { isDefault: true } });
    assert.deepEqual(await defaults(), [second.id]);
    await api.put(`/api/addresses/${second.id}`, { as: shopper, body: { isDefault: false } });
    assert.deepEqual(await defaults(), [second.id]);
    assert.notEqual(first.id, second.id);
  });
  it("DELETE keeps the row for old orders, and picks a new default", async () => {
    await add();
    await add({ city: "Nashik" });
    const [first, second] = await list();
    assert.equal((await api.delete(`/api/addresses/${first.id}`, { as: shopper })).status, 200);
    assert.deepEqual(await defaults(), [second.id]);
    assert.equal((await list()).length, 1);
    assert.ok((await prisma.address.findUnique({ where: { id: first.id } })).deletedAt);
    assert.equal((await api.delete(`/api/addresses/${first.id}`, { as: shopper })).status, 404);
    assert.equal((await api.put(`/api/addresses/${first.id}`, { as: shopper, body: { city: "X city" } })).status, 404);
  });
  it("keeps everyone else out, staff and the owner included", async () => {
    await add();
    const [{ id }] = await list();
    for (const other of [await make.customer(), await make.staff("orders"), await make.owner()]) {
      assert.deepEqual(await list(other), []);
      assert.equal((await api.put(`/api/addresses/${id}`, { as: other, body: { city: "Stolen" } })).status, 404);
      assert.equal((await api.delete(`/api/addresses/${id}`, { as: other })).status, 404);
    }
    assert.equal((await list())[0].city, "Pune");
  });
  it("answers 404 for an id that isn't a number", async () => {
    assert.equal((await api.delete("/api/addresses/abc", { as: shopper })).status, 404);
  });
});

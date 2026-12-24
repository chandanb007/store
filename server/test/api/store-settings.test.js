const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");

let api, prisma, make, owner;
before(async () => {
  ({ api, prisma, make } = await startStore());
  owner = await make.owner();
});

describe("theme", () => {
  const URL_ = "/api/settings/theme";
  let staff;
  before(async () => { staff = await make.staff("theme"); });
  const theme = async () => (await api.get(URL_)).data.theme;
  const save = (body) => api.put(URL_, { as: staff, body });
  it("starts with the defaults and saves part of it", async () => {
    const { data } = await api.get(URL_);
    assert.deepEqual(data.theme, data.defaults);
    assert.equal((await save({ primaryGold: "#AABBCC", logoText: "  Asha's  " })).status, 200);
    assert.deepEqual(await theme(), { ...data.defaults, primaryGold: "#aabbcc", logoText: "Asha's" });
    await save({ announcement: "" });
    assert.equal((await theme()).logoText, "Asha's");
  });
  it("refuses anything that could break or take over the page", async () => {
    const before = await theme();
    for (const body of [{ primaryGold: "red" }, { bgDark: "#fff;} body{display:none" }, { serifFont: "Comic Sans" }, { radius: "99px" }, { radius: "4px;x" }, { logoText: "" }, { logoText: "x".repeat(31) }, { announcement: "x".repeat(161) }, { defaultMode: "neon" }, { logoText: null }]) {
      assert.equal((await save(body)).status, 400, JSON.stringify(body));
    }
    await save({ evil: "yes" });
    assert.deepEqual(await theme(), before);
  });
  it("saves both when two changes arrive together", async () => {
    const replies = await Promise.all([save({ tagline: "One" }), save({ logoSubtext: "Two" }), save({ radius: "3px" })]);
    assert.deepEqual(replies.map((r) => r.status), [200, 200, 200]);
    const now = await theme();
    assert.deepEqual([now.tagline, now.logoSubtext, now.radius], ["One", "Two", "3px"]);
  });
  it("can be saved while people are browsing", async () => {
    let done = false;
    const visitors = [1, 2, 3, 4].map(async () => { while (!done) await theme(); });
    const statuses = [];
    for (let i = 0; i < 20; i += 1) statuses.push((await save({ tagline: `Number ${i}` })).status);
    done = true;
    await Promise.all(visitors);
    assert.deepEqual([...new Set(statuses)], [200]);
    assert.equal((await theme()).tagline, "Number 19");
  });
  it("goes back to the defaults", async () => {
    assert.equal((await api.delete(URL_, { as: staff })).status, 200);
    const { data } = await api.get(URL_);
    assert.deepEqual(data.theme, data.defaults);
    assert.equal((await api.delete(URL_, { as: staff })).status, 200);
  });
});

describe("invoices and GST settings", () => {
  const ADMIN = "/api/admin/business";
  const DETAILS = { name: "Asha Traders", address: "12 Lake Road\nPune", state: "Maharashtra", email: "help@asha.test", phone: "98765 43210", gstRegistered: false };
  const REGISTERED = { ...DETAILS, gstRegistered: true, gstin: "27AAPFU0939F1ZV", defaultRate: 18 };
  const save = (body) => api.put(`${ADMIN}/details`, { as: owner, body });
  const get = async () => (await api.get(ADMIN, { as: owner })).data;
  const categories = (list) => api.put(`${ADMIN}/categories`, { as: owner, body: { categories: list } });

  it("aren't registered until you say so", async () => {
    const data = await get();
    assert.deepEqual([data.saved, data.details.gstRegistered, data.details.name], [false, false, "Test Store"]);
    assert.ok(data.rates.includes(18) && data.states.includes("Kerala"));
  });
  it("refuse details that would make wrong invoices", async () => {
    const cases = [
      { ...DETAILS, name: "" }, { ...DETAILS, state: "Atlantis" }, { ...DETAILS, email: "x" }, { ...DETAILS, phone: "abc" }, { ...DETAILS, gstRegistered: undefined },
      { ...REGISTERED, gstin: "" }, { ...REGISTERED, gstin: "27AAPFU0939F1ZX" }, { ...REGISTERED, state: "Kerala" }, { ...REGISTERED, defaultRate: null }, { ...REGISTERED, defaultRate: 17 },
    ];
    for (const body of cases) {
      const reply = await save(body);
      assert.equal(reply.status, 400, JSON.stringify(body));
      assert.doesNotMatch(reply.message, /"|undefined/);
    }
    assert.equal((await get()).saved, false);
  });
  it("use the product's rate, then its category's, then the usual one, from then on", async () => {
    const early = await make.order();
    assert.equal(early.items[0].gstRate, null);
    assert.equal((await save({ ...REGISTERED, gstin: " 27aapfu0939f1zv " })).status, 200);
    assert.equal((await get()).details.gstin, "27AAPFU0939F1ZV");

    const shelf = await make.category();
    const [own, fromShelf, usual] = [await make.product({ categoryId: shelf.id, gstRate: 5, hsnCode: "6109" }), await make.product({ categoryId: shelf.id }), await make.product()];
    assert.equal((await categories([{ id: shelf.id, gstRate: 12, hsnCode: "94 05" }])).status, 200);
    const order = await make.order({ lines: [[own, 1], [fromShelf, 1], [usual, 1]] });
    const by = Object.fromEntries(order.items.map((i) => [i.variantId, [i.gstRate, i.hsnCode]]));
    assert.deepEqual([by[own.id], by[fromShelf.id], by[usual.id]], [[5, "6109"], [12, "9405"], [18, null]]);
    assert.equal((await make.loadOrder({ id: early.id })).items[0].gstRate, null, "old orders stay as they were");

    await save(DETAILS);
    assert.equal((await make.order()).items[0].gstRate, null, "no GST once it's switched off");
  });
  it("count what still needs a code or a rate", async () => {
    const before = await get();
    const item = await make.product();
    let now = await get();
    assert.deepEqual([now.products, now.withoutHsn, now.withoutRate], [before.products + 1, before.withoutHsn + 1, before.withoutRate + 1]);
    await categories([{ id: item.product.categoryId, gstRate: 0, hsnCode: "9405" }]);
    now = await get();
    assert.deepEqual([now.withoutHsn, now.withoutRate], [before.withoutHsn, before.withoutRate]);
    assert.deepEqual(now.categories.filter((c) => c.id === item.product.categoryId).map((c) => [c.gstRate, c.hsnCode, c.products]), [[0, "9405", 1]]);
  });
  it("change all chosen categories or none", async () => {
    const shelf = await make.category();
    const good = { id: shelf.id, gstRate: 5, hsnCode: "6109" };
    for (const list of [undefined, [], "x", [good, { id: "1" }], [good, { ...good, gstRate: 7 }], [good, { ...good, hsnCode: "12345" }]]) assert.equal((await categories(list)).status, 400, JSON.stringify(list));
    assert.equal((await categories([good, { ...good, id: 999999 }])).status, 404);
    assert.equal((await prisma.category.findUnique({ where: { id: shelf.id } })).gstRate, null);
  });
});

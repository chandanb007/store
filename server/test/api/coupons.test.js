const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");

describe("/api/admin/coupon", () => {
  let api;
  let prisma;
  let make;
  let staff;
  before(async () => {
    ({ api, prisma, make } = await startStore());
    staff = await make.staff("coupons");
  });
  const create = (values) => api.post("/api/admin/coupon", { as: staff, body: make.couponFields(values) });
  const update = (id, body) => api.put(`/api/admin/coupon/${id}`, { as: staff, body });
  const get = (id) => api.get(`/api/admin/coupon/${id}`, { as: staff });
  const list = async (query = "") => (await api.get(`/api/admin/coupon${query}`, { as: staff })).data;
  const used = async (values) => {
    const coupon = await make.coupon(values);
    await make.order({ couponCode: coupon.code });
    return coupon;
  };

  it("creates one, with its customers", async () => {
    const people = [await make.customer(), await make.customer()];
    const reply = await create({ code: " diwali-26 ", discountType: "PERCENTAGE", discountValue: 20, userIds: people.map((p) => p.id) });
    assert.equal(reply.status, 201);
    const { data } = await get(reply.data.id);
    assert.deepEqual([data.code, data.state, data.isUsed, data.usedCount], ["DIWALI-26", "active", false, 0]);
    assert.deepEqual(data.customers.map((c) => c.email), people.map((p) => p.email));
    assert.doesNotMatch(JSON.stringify(data), /password/);
  });
  it("refuses terms that make no sense", async () => {
    const cases = [
      { code: "A B" }, { code: "AB" }, { discountType: "PERCENTAGE", discountValue: 101 }, { discountValue: 0 }, { discountValue: 10.5 }, { discountType: "GIFT" },
      { endDate: new Date(Date.now() - 5 * make.DAY).toISOString() }, { usageLimit: 0 }, { minimumAmount: -1 }, { name: "" }, { usedCount: 5 }, { userIds: [999999] },
    ];
    for (const values of cases) assert.equal((await create(values)).status, 400, JSON.stringify(values));
  });
  it("refuses a code that is taken", async () => {
    const { code } = await make.coupon();
    const reply = await create({ code: code.toLowerCase() });
    assert.equal(reply.status, 400);
    assert.match(reply.message, /already used by another/);
    const other = await make.coupon();
    assert.equal((await update(other.id, { code })).status, 400);
  });
  it("adds customers without doubling them", async () => {
    const [a, b] = [await make.customer(), await make.customer()];
    const { id } = await make.coupon();
    const assign = (userIds) => api.post(`/api/admin/coupon/${id}/users`, { as: staff, body: { userIds } });
    assert.equal((await assign([a.id])).status, 200);
    assert.equal((await assign([a.id, b.id])).status, 200);
    assert.equal((await get(id)).data.customers.length, 2);
    assert.equal((await assign([999999])).status, 400);
    assert.equal((await assign([])).status, 400);
  });
  it("lists coupons with their state, what they gave, and filters", async () => {
    const coupon = await used({ name: "Findable", discountValue: 120 });
    await make.coupon({ name: "Findable old", startDate: new Date(Date.now() - 3 * make.DAY), endDate: new Date(Date.now() - make.DAY) });
    await make.coupon({ name: "Findable later", startDate: new Date(Date.now() + make.DAY), endDate: new Date(Date.now() + 2 * make.DAY) });
    const all = await list("?search=findable");
    assert.equal(all.pagination.totalRecords, 3);
    const row = all.coupons.find((c) => c.id === coupon.id);
    assert.deepEqual([row.state, row.isUsed, row.discountGiven, row.sales], ["active", true, 120, 980]);
    assert.deepEqual((await list("?search=findable&state=expired")).coupons.map((c) => c.name), ["Findable old"]);
    assert.deepEqual((await list("?search=findable&state=scheduled")).coupons.map((c) => c.name), ["Findable later"]);
    assert.equal((await list("?search=findable&pageSize=2&page=2")).coupons.length, 1);
    assert.equal((await api.get("/api/admin/coupon?state=nope", { as: staff })).status, 400);
    assert.equal((await api.get("/api/admin/coupon?type=nope", { as: staff })).status, 400);
  });
  it("doesn't count cancelled orders as sales", async () => {
    const coupon = await make.coupon();
    const order = await make.order({ couponCode: coupon.code });
    await api.patch(`/api/order/${order.id}/status`, { as: order.shopper });
    const [row] = (await list(`?search=${coupon.code}`)).coupons;
    assert.deepEqual([row.discountGiven, row.sales], [0, 0]);
  });
  it("changes an unused coupon freely", async () => {
    const { id } = await make.coupon();
    assert.equal((await update(id, { code: "CHANGED-1", discountValue: 250, minimumAmount: 900 })).status, 200);
    const { data } = await get(id);
    assert.deepEqual([data.code, data.discountValue, data.minimumAmount], ["CHANGED-1", 250, 900]);
    assert.equal((await update(id, { discountType: "PERCENTAGE" })).status, 400, "250 percent");
    assert.equal((await update(id, { endDate: new Date(Date.now() - 9 * make.DAY).toISOString() })).status, 400, "ends before it starts");
    assert.equal((await update(id, {})).status, 400);
  });
  it("keeps the terms of a used coupon", async () => {
    const { id, code } = await used();
    for (const body of [{ code: "NEWCODE" }, { discountValue: 5 }, { discountType: "FREE_SHIPPING" }, { minimumAmount: 5 }]) assert.equal((await update(id, body)).status, 400, JSON.stringify(body));
    assert.equal((await update(id, { name: "New name", usageLimit: 5, code, discountValue: 100 })).status, 200, "sent unchanged is fine");
    assert.equal((await get(id)).data.name, "New name");
  });
  it("can't set a limit below what was already used", async () => {
    const coupon = await make.coupon({ usagePerUser: null });
    await make.order({ couponCode: coupon.code });
    await make.order({ couponCode: coupon.code });
    assert.equal((await update(coupon.id, { usageLimit: 1 })).status, 400);
    assert.equal((await update(coupon.id, { usageLimit: 2 })).status, 200);
    assert.equal((await get(coupon.id)).data.state, "usedup");
  });
  it("replaces the list of customers", async () => {
    const [a, b, c] = [await make.customer(), await make.customer(), await make.customer()];
    const { id } = await make.coupon({ assignments: { create: [{ userId: a.id }, { userId: b.id }] } });
    await update(id, { userIds: [b.id, c.id] });
    assert.deepEqual((await get(id)).data.customers.map((x) => x.id).sort(), [b.id, c.id].sort());
    await update(id, { userIds: [] });
    assert.deepEqual((await get(id)).data.customers, []);
  });
  it("is switched off and on", async () => {
    const { id } = await make.coupon();
    const set = (isEnabled) => api.put(`/api/admin/coupon/${id}/status`, { as: staff, body: { isEnabled } });
    assert.equal((await set(false)).status, 200);
    assert.equal((await get(id)).data.state, "disabled");
    await set(true);
    assert.equal((await get(id)).data.state, "active");
    assert.equal((await set("maybe")).status, 400);
  });
  it("deletes an unused coupon, never a used one", async () => {
    const { id } = await make.coupon({ assignments: { create: { userId: (await make.customer()).id } } });
    assert.equal((await api.delete(`/api/admin/coupon/${id}`, { as: staff })).status, 200);
    assert.equal((await get(id)).status, 404);
    const kept = await used();
    assert.equal((await api.delete(`/api/admin/coupon/${kept.id}`, { as: staff })).status, 400);
    assert.equal(await prisma.coupon.count({ where: { id: kept.id } }), 1);
  });
  it("answers 404 for one that doesn't exist", async () => {
    assert.equal((await get(999999)).status, 404);
    assert.equal((await update(999999, { name: "x" })).status, 404);
    assert.equal((await api.delete("/api/admin/coupon/999999", { as: staff })).status, 404);
  });
});

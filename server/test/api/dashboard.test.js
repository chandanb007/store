const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");

let api, prisma, make, staff, lamp;
const DAY = 86400000;
const URL_ = "/api/admin/dashboard";
const overview = async (range = "30d") => (await api.get(`${URL_}?range=${range}`, { as: staff })).data;
const goal = (monthlyTarget) => api.put(`${URL_}/goal`, { as: staff, body: { monthlyTarget } });

/* Now: 2100 delivered, 1100 waiting, 1100 cancelled. 31 days ago: 1100 waiting. */
before(async () => {
  ({ api, prisma, make } = await startStore());
  staff = await make.staff("reports");
  lamp = await make.product({ title: "Lamp", qty: 20 });
  const shopper = await make.customer({ firstName: "Asha" });
  await make.order({ shopper, lines: [[lamp, 2]], status: "DELIVERED" });
  await make.order({ shopper, lines: [[lamp, 1]] });
  await make.order({ shopper, lines: [[lamp, 1]], status: "CANCELLED" });
  const old = await make.order({ lines: [[lamp, 1]] });
  await prisma.order.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 31 * DAY) } });
});

describe("overview", () => {
  it("adds up the period and compares it with the one before", async () => {
    const { kpis } = await overview();
    assert.deepEqual(kpis.revenue, { value: 3200, previous: 1100, change: 190.9 });
    assert.deepEqual([kpis.orders.value, kpis.averageOrder.value, kpis.itemsSold.value, kpis.cancelled.value, kpis.buyers], [2, 1600, 3, 1, 1]);
    assert.equal(kpis.newCustomers.value, await prisma.user.count({ where: { role: "CUSTOMER" } }));
  });
  it("draws a chart that adds up to the total, for every period", async () => {
    const points = { today: 24, "7d": 7, "30d": 30, "90d": null, month: new Date().getDate(), "12m": 12 };
    for (const [range, length] of Object.entries(points)) {
      const { trend, kpis, range: used } = await overview(range);
      assert.equal(used.key, range);
      if (length) assert.equal(trend.length, length, range);
      assert.equal(trend.reduce((n, t) => n + t.revenue, 0), kpis.revenue.value, range);
      assert.equal(trend.reduce((n, t) => n + t.orders, 0), kpis.orders.value, range);
      assert.ok(kpis.revenue.value >= 3200);
    }
  });
  it("refuses unknown periods", async () => {
    for (const range of ["5y", "constructor", "toString"]) assert.equal((await api.get(`${URL_}?range=${range}`, { as: staff })).status, 400, range);
    assert.equal((await api.get(URL_, { as: staff })).data.range.key, "30d");
  });
  it("splits sales by status, payment, product and category", async () => {
    const data = await overview();
    const status = Object.fromEntries(data.statusBreakdown.map((s) => [s.status, [s.orders, s.value]]));
    assert.deepEqual([status.DELIVERED, status.PENDING, status.CANCELLED, status.SHIPPED], [[1, 2100], [1, 1100], [1, 1100], [0, 0]]);
    assert.deepEqual(data.paymentMethods, [{ method: "COD", orders: 2, revenue: 3200 }]);
    assert.deepEqual(data.topProducts, [{ productId: lamp.productId, title: "Lamp", qty: 3, revenue: 3000 }]);
    assert.deepEqual(data.topCategories.map((c) => [c.categoryId, c.revenue]), [[lamp.product.categoryId, 3000]]);
  });
  it("shows the work waiting, whatever the period", async () => {
    const before = (await overview("today")).attention;
    assert.deepEqual([before.toConfirm, before.overdue, before.inTransit.orders], [{ orders: 2, value: 2200 }, 1, 0]);
    const sent = await make.order({ lines: [[lamp, 1]], status: "SHIPPED" });
    const { attention } = await overview("today");
    assert.deepEqual([attention.inTransit, attention.codToCollect], [{ orders: 1, value: 1100 }, { orders: 1, value: 1100 }]);
    await api.patch(`/api/admin/orders/${sent.id}`, { as: await make.staff("orders"), body: { status: "DELIVERED" } });
    assert.equal((await overview("today")).attention.codToCollect.orders, 0);
  });
  it("warns about low stock, but not for hidden or deleted products", async () => {
    const [none, few] = [await make.product({ qty: 0 }), await make.product({ qty: 5 })];
    await make.product({ qty: 6 });
    await make.product({ qty: 0, enabled: false });
    await make.product({ qty: 0, deletedAt: new Date() });
    await make.product({ qty: 0, variant: { isEnabled: false } });
    const { attention, stockAlerts } = await overview();
    assert.deepEqual([attention.outOfStock, attention.lowStock], [1, 1]);
    assert.deepEqual(stockAlerts.map((s) => s.variantId), [none.id, few.id]);
  });
  it("lists the latest orders and customers without private data", async () => {
    const { recentOrders, recentCustomers, lastOrderAt } = await overview();
    assert.ok(recentOrders.length >= 4 && recentCustomers.length <= 5);
    assert.equal(recentOrders[0].createdAt, lastOrderAt);
    assert.deepEqual(recentOrders.map((o) => o.createdAt), recentOrders.map((o) => o.createdAt).sort().reverse());
    assert.doesNotMatch(JSON.stringify(recentCustomers), /password|permissions/);
  });
});

describe("monthly goal", () => {
  it("measures this month's sales against it", async () => {
    const { revenue } = (await api.get(`${URL_}/goal`, { as: staff })).data;
    const { data } = await goal(revenue * 4);
    assert.deepEqual([data.target, data.revenue, data.progress], [revenue * 4, revenue, 25]);
    assert.ok(data.projected >= revenue && data.neededPerDay > 0 && data.neededPerDay <= revenue * 3 && data.daysLeft >= 1);
    assert.equal((await overview()).goal.target, revenue * 4);
    const reached = (await goal(revenue)).data;
    assert.deepEqual([reached.progress, reached.neededPerDay], [100, 0]);
  });
  it("refuses goals that make no sense, and keeps the old one", async () => {
    await goal(50000);
    for (const value of [0, -5, 1.5, "lots", 1e11]) assert.equal((await goal(value)).status, 400, String(value));
    assert.equal((await api.get(`${URL_}/goal`, { as: staff })).data.target, 50000);
  });
  it("can be removed", async () => {
    const { data } = await goal(null);
    assert.deepEqual([data.target, data.progress, data.neededPerDay], [null, null, 0]);
  });
  it("survives several saves at once", async () => {
    const replies = await Promise.all([1000, 2000, 3000, 4000].map(goal));
    assert.deepEqual(replies.map((r) => r.status), [200, 200, 200, 200]);
    assert.ok([1000, 2000, 3000, 4000].includes((await api.get(`${URL_}/goal`, { as: staff })).data.target));
  });
});

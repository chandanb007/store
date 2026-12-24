const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");

let api, prisma, make, staff, x, y, idle, asha, bina, chand, code;
const orders = {};
const report = async (type, query = "from=2024-03-01&to=2024-03-31") => (await api.get(`/api/admin/reports/${type}?${query}`, { as: staff })).data;

/*
 * March 2024, from orders placed through the checkout (100 for delivery):
 *   delivered  Asha   5 March          2 x 1000        2100
 *   coupon     Bina   5 March          1 x 500 - 100    500
 *   cancelled  Asha  20 March          1 x 1000        1100
 *   shipped    Bina  31 March, 23:30   1 x 500          600
 * and around it:
 *   before     Asha  10 February       1 x 1000        1100
 *   after      Chand  1 April, 00:00   1 x 500          600
 */
before(async () => {
  ({ api, prisma, make } = await startStore());
  staff = await make.staff("reports");
  [x, y, idle] = [await make.product({ price: 1000, title: "Lamp" }), await make.product({ price: 500, title: "Rug" }), await make.product({ price: 900, discountedPrice: 700, qty: 3, title: "Vase" })];
  await prisma.productVariant.update({ where: { id: idle.id }, data: { createdAt: new Date(2023, 0, 1) } });
  asha = await make.customer({ firstName: "Asha", lastName: "Rao", createdAt: new Date(2024, 2, 2) });
  bina = await make.customer({ firstName: "Bina", createdAt: new Date(2024, 1, 20) });
  chand = await make.customer({ firstName: "Chand" });
  ({ code } = await make.coupon());
  const place = async (name, when, values) => {
    const { id } = await make.order(values);
    orders[name] = await prisma.order.update({ where: { id }, data: { createdAt: when } });
  };
  await place("before", new Date(2024, 1, 10, 12), { shopper: asha, lines: [[x, 1]] });
  await place("delivered", new Date(2024, 2, 5, 10), { shopper: asha, lines: [[x, 2]], status: "DELIVERED" });
  await place("coupon", new Date(2024, 2, 5, 11), { shopper: bina, lines: [[y, 1]], couponCode: code });
  await place("cancelled", new Date(2024, 2, 20), { shopper: asha, lines: [[x, 1]], status: "CANCELLED" });
  await place("shipped", new Date(2024, 2, 31, 23, 30), { shopper: bina, lines: [[y, 1]], status: "SHIPPED" });
  await place("after", new Date(2024, 3, 1), { shopper: chand, lines: [[y, 1]] });
});

describe("choosing the dates", () => {
  it("includes both days and compares with the same length before", async () => {
    const { range } = await report("sales");
    assert.deepEqual(range, { from: "2024-03-01", to: "2024-03-31", days: 31, previousFrom: "2024-01-30", previousTo: "2024-02-29", granularity: "day" });
    assert.equal((await report("sales", "")).range.days, 30);
  });
  it("groups long periods into weeks and months, or as asked", async () => {
    const grouping = async (query) => (await report("sales", query)).range.granularity;
    assert.deepEqual([await grouping("from=2024-03-01&to=2024-04-01"), await grouping("from=2024-01-01&to=2024-12-31"), await grouping("from=2024-01-01&to=2024-12-31&groupBy=day")], ["week", "month", "day"]);
  });
  it("refuses dates and reports that don't exist", async () => {
    const status = async (path) => (await api.get(`/api/admin/reports/${path}`, { as: staff })).status;
    for (const query of ["from=yesterday", "from=2024-02-31&to=2024-03-31", "from=2024-13-01", "to=2024-00-10", "from=2024-03-02&to=2024-03-01", "from=2000-01-01&to=2024-01-01", "groupBy=hour"]) assert.equal(await status(`sales?${query}`), 400, query);
    for (const type of ["nothing", "constructor", "toString"]) assert.equal(await status(type), 404, type);
  });
});

describe("sales report", () => {
  it("adds up the period without cancelled orders", async () => {
    const { kpis } = await report("sales");
    const values = Object.fromEntries(Object.entries(kpis).map(([key, { value }]) => [key, value]));
    assert.deepEqual(values, { revenue: 3200, orders: 3, averageOrder: 1067, itemsSold: 4, discount: 100, shipping: 300, cancelled: 1, cancelledValue: 1100, cancellationRate: 25 });
    assert.deepEqual([kpis.revenue.previous, kpis.revenue.change], [1100, 190.9]);
    assert.equal(kpis.cancelled.change, null, "nothing before to compare with");
  });
  it("puts each order on its day, and shows quiet days as zero", async () => {
    const { trend } = await report("sales");
    assert.equal(trend.length, 31);
    const day = (d) => trend.find((t) => t.period === `2024-03-${d}`);
    assert.deepEqual(day("05"), { period: "2024-03-05", revenue: 2600, orders: 2, itemsSold: 3, cancelled: 0 });
    assert.deepEqual(day("20"), { period: "2024-03-20", revenue: 0, orders: 0, itemsSold: 0, cancelled: 1 });
    assert.equal(day("31").revenue, 600);
    assert.equal(day("06").revenue, 0);
  });
  it("starts weeks on Monday and loses nothing", async () => {
    const { trend } = await report("sales", "from=2024-03-01&to=2024-03-31&groupBy=week");
    assert.deepEqual(trend.map((t) => [t.period, t.revenue]), [["2024-02-26", 0], ["2024-03-04", 2600], ["2024-03-11", 0], ["2024-03-18", 0], ["2024-03-25", 600]]);
  });
  it("shows what was collected, what is due and what was given back", async () => {
    const { byStatus, byPaymentMethod, collection } = await report("sales");
    assert.deepEqual(collection, { received: 2100, awaiting: 1100, failed: 0, refunded: 0 });
    assert.deepEqual(byPaymentMethod, [{ method: "COD", orders: 3, revenue: 3200 }]);
    assert.deepEqual(byStatus.map((s) => `${s.status} ${s.orders} ${s.value}`).sort(), ["CANCELLED 1 1100", "DELIVERED 1 2100", "PENDING 1 500", "SHIPPED 1 600"]);
    const payment = (data) => prisma.payment.update({ where: { orderId: orders.delivered.id }, data });
    await payment({ refundedAmount: 300 });
    assert.deepEqual((await report("sales")).collection, { received: 1800, awaiting: 1100, failed: 0, refunded: 300 });
    await payment({ refundedAmount: 2100, paymentStatus: "REFUNDED" });
    assert.deepEqual((await report("sales")).collection, { received: 0, awaiting: 1100, failed: 0, refunded: 2100 });
    await payment({ refundedAmount: 0, paymentStatus: "SUCCESS" });
  });
});

describe("product report", () => {
  it("ranks what sold, and compares with before", async () => {
    const { summary, topProducts, categories } = await report("products");
    assert.deepEqual(summary, { revenue: 3000, units: 4, productsSold: 2, noSales: 1 });
    assert.deepEqual(topProducts.map((p) => [p.productTitle, p.units, p.revenue, p.orders, p.share, p.previousUnits, p.unitsChange]), [["Lamp", 2, 2000, 1, 66.7, 1, 100], ["Rug", 2, 1000, 2, 33.3, 0, null]]);
    assert.deepEqual(categories.map((c) => [c.units, c.revenue]), [[2, 2000], [2, 1000]]);
  });
  it("lists what didn't sell, but not what is newer or switched off", async () => {
    const { noSales } = await report("products");
    assert.deepEqual(noSales.map((v) => [v.productTitle, v.stock, v.price, v.stockValue]), [["Vase", 3, 700, 2100]]);
    await prisma.productVariant.update({ where: { id: idle.id }, data: { isEnabled: false } });
    assert.equal((await report("products")).noSales.length, 0);
    await prisma.productVariant.update({ where: { id: idle.id }, data: { isEnabled: true } });
  });
  it("counts wishlists and carts", async () => {
    await make.fillCart(chand, [[idle, 2]]);
    const list = await prisma.wishList.upsert({ where: { userId: chand.id }, create: { userId: chand.id }, update: {} });
    await prisma.wishListItem.create({ data: { wishListId: list.id, productVariantId: idle.id } });
    const row = (await report("products")).demand.find((d) => d.variantId === idle.id);
    assert.deepEqual([row.wishlisted, row.inCarts, row.cartUnits, row.stock], [1, 1, 2, 3]);
  });
});

describe("stock report", () => {
  it("values the stock and says how long it lasts", async () => {
    const { stock, summary } = await report("inventory");
    const row = (variant) => stock.find((s) => s.variantId === variant.id);
    assert.deepEqual([row(idle).stockValue, row(idle).state, row(idle).daysOfCover], [2100, "LOW", null]);
    // 10 at first, 3 sold (the cancelled one came back); 2 of them in these 30 days.
    assert.deepEqual([row(x).stock, row(x).soldLast30, row(x).daysOfCover, row(x).state], [7, 2, 105, "OK"]);
    assert.deepEqual([summary.variants, summary.units, summary.stockValue], [3, 7 + 7 + 3, 7000 + 3500 + 2100]);
  });
  it("uses your own low-stock number, zero included", async () => {
    const low = async (n) => { const { lowStockThreshold, summary } = await report("inventory", `lowStock=${n}`); return [lowStockThreshold, summary.lowStock, summary.outOfStock]; };
    assert.deepEqual([await low(2), await low(3), await low(7), await low(0), await low(""), await low("abc")], [[2, 0, 0], [3, 1, 0], [7, 3, 0], [0, 0, 0], [5, 1, 0], [5, 1, 0]]);
    await prisma.productVariant.update({ where: { id: idle.id }, data: { qty: 0 } });
    assert.deepEqual(await low(2), [2, 0, 1]);
    await prisma.productVariant.update({ where: { id: idle.id }, data: { qty: 3 } });
  });
  it("lists stock movements with their orders", async () => {
    const { movements, movementsByType, movementsTotal } = await report("inventory", "");
    assert.equal(movementsTotal, movements.length);
    assert.equal(movementsByType.reduce((n, t) => n + t.entries, 0), movementsTotal);
    assert.equal(movements.filter((m) => m.orderNumber === orders.cancelled.orderNumber && m.sku === x.sku).length, 2, "out, and back in");
    assert.equal((await report("inventory")).movementsTotal, 0);
  });
});

describe("customer report", () => {
  it("tells new buyers from returning ones", async () => {
    const { summary, trend } = await report("customers", "from=2024-03-01&to=2024-03-31&groupBy=month");
    assert.deepEqual(summary, { signups: { value: 1, previous: 1, change: 0 }, buyers: 2, newBuyers: 1, returningBuyers: 1, revenuePerBuyer: 1600, repeatRate: 66.7, averageLifetimeValue: 1633 });
    assert.deepEqual(trend, [{ period: "2024-03-01", signups: 1, firstTimeBuyers: 1, returningBuyers: 1 }]);
  });
  it("ranks the best customers", async () => {
    const { topCustomers } = await report("customers");
    assert.deepEqual(topCustomers.map((c) => [c.name, c.orders, c.spent, c.lifetimeOrders, c.lifetimeSpent]), [["Asha Rao", 1, 2100, 2, 3200], ["Bina", 2, 1100, 2, 1100]].map((row) => (row[0] === "Bina" ? [`Bina ${bina.lastName}`, ...row.slice(1)] : row)));
    assert.equal(topCustomers[0].firstOrderAt, orders.before.createdAt.toISOString());
    assert.doesNotMatch(JSON.stringify(topCustomers), /password/);
  });
});

describe("coupon report", () => {
  it("shows what each code cost and brought in", async () => {
    const { summary, coupons } = await report("coupons");
    assert.deepEqual(summary, { ordersWithCoupon: 1, couponShare: 33.3, discount: 100, revenue: 500, averageOrderWithCoupon: 500, averageOrderWithout: 1350 });
    assert.deepEqual(coupons.map((c) => [c.code, c.uses, c.customers, c.averageDiscount, c.returnOnDiscount, c.state]), [[code, 1, 1, 100, 5, "Active"]]);
  });
  it("lists unused codes with their state", async () => {
    const day = 86400000;
    const made = {
      Disabled: await make.coupon({ isEnabled: false }), Scheduled: await make.coupon({ startDate: new Date(Date.now() + day), endDate: new Date(Date.now() + 2 * day) }),
      Expired: await make.coupon({ startDate: new Date(Date.now() - 2 * day), endDate: new Date(Date.now() - day) }), "Used up": await make.coupon({ usageLimit: 1, usedCount: 1 }),
    };
    const { unused } = await report("coupons");
    for (const [state, coupon] of Object.entries(made)) assert.equal(unused.find((c) => c.code === coupon.code)?.state, state);
    assert.ok(!unused.some((c) => c.code === code));
  });
});

describe("operations report", () => {
  it("shows open orders by age, with the late ones", async () => {
    const fresh = await make.order({ shopper: chand });
    const { summary, backlog, oldestOpen } = await report("operations");
    assert.deepEqual([summary.openOrders, summary.openValue, summary.overdue, summary.cancellationRate], [5, 1100 + 500 + 600 + 600 + fresh.grandTotal, 3, 25]);
    const pending = backlog.find((b) => b.status === "PENDING");
    assert.deepEqual([pending.orders, pending["Under 1 day"], pending["Over 7 days"]], [4, 1, 3]);
    assert.equal(oldestOpen[0].orderNumber, orders.before.orderNumber);
    assert.ok(!oldestOpen.some((o) => o.status === "SHIPPED"));
  });
  it("counts each delivery once, whatever is added later", async () => {
    const { id } = orders.delivered;
    const history = (when) => prisma.orderStatusHistory.updateMany({ where: { orderId: id, status: "DELIVERED", createdAt: { gt: new Date(2025, 0, 1) } }, data: { createdAt: when } });
    await history(new Date(2024, 2, 7, 10));
    // What the store writes when a refund fails after delivery.
    await prisma.orderStatusHistory.create({ data: { orderId: id, status: "DELIVERED", remarks: "Refund of ₹300 failed" } });
    await history(new Date(2024, 2, 25, 10));
    const { summary } = await report("operations");
    assert.deepEqual([summary.deliveredInRange, summary.averageDeliveryHours, summary.medianDeliveryHours], [1, 48, 48]);
    assert.equal((await report("operations", "from=2024-03-20&to=2024-03-31")).summary.deliveredInRange, 0, "a failed refund isn't a delivery");
  });
  it("adds up each place", async () => {
    assert.deepEqual((await report("operations")).topLocations, [{ location: "Pune, Maharashtra", orders: 3, revenue: 3200 }]);
  });
});

describe("every report", () => {
  it("works for a period with nothing in it", async () => {
    for (const type of ["sales", "products", "inventory", "customers", "coupons", "operations"]) {
      const reply = await api.get(`/api/admin/reports/${type}?from=2020-01-01&to=2020-01-31`, { as: staff });
      assert.equal(reply.status, 200, type);
      assert.doesNotMatch(JSON.stringify(reply.data), /NaN|Infinity/);
    }
  });
});

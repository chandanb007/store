const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");

let api;
let prisma;
let make;
let staff;
before(async () => {
  ({ api, prisma, make } = await startStore());
  staff = await make.staff("orders");
});
const cancel = (order, as = order.shopper, body = {}) => api.patch(`/api/order/${order.id}/status`, { as, body });
const save = (order, body) => api.patch(`/api/admin/orders/${order.id}`, { as: staff, body });
const moves = (order) => prisma.inventoryTransaction.findMany({ where: { orderId: order.id }, orderBy: { id: "asc" } });

describe("/api/order (customers)", () => {
  it("lists only the customer's own orders, newest first", async () => {
    const shopper = await make.customer();
    const first = await make.order({ shopper });
    const second = await make.order({ shopper });
    await make.order();
    const { data } = await api.get("/api/order", { as: shopper });
    assert.deepEqual(data.map((o) => o.id), [second.id, first.id]);
    assert.equal(data[0].items[0].productTitle, second.items[0].productTitle);
    assert.equal(data[0].returnInfo, null, "not delivered yet");
  });
  it("opens an order by id and by number, for its customer only", async () => {
    const order = await make.order();
    const byId = `/api/order/${order.id}`;
    const byNumber = `/api/order/details/${order.orderNumber}`;
    const mine = await api.get(byId, { as: order.shopper });
    assert.equal(mine.data.orderNumber, order.orderNumber);
    assert.doesNotMatch(mine.bytes.toString(), /"password"/);
    assert.equal((await api.get(byNumber, { as: order.shopper })).data.id, order.id);
    for (const other of [await make.customer(), await make.staff("products", "customers")]) {
      assert.equal((await api.get(byId, { as: other })).status, 404);
      assert.equal((await api.get(byNumber, { as: other })).status, 400);
    }
    assert.equal((await api.get(byId, { as: staff })).status, 200, "the orders team may");
  });

  it("cancelling puts the stock back and keeps a note", async () => {
    const lamp = await make.product({ qty: 10 });
    const order = await make.order({ lines: [[lamp, 3]] });
    assert.equal(await make.stockOf(lamp), 7);
    assert.equal((await cancel(order, order.shopper, { remark: "Changed my mind" })).status, 200);
    assert.equal(await make.stockOf(lamp), 10);
    const saved = await make.loadOrder({ id: order.id });
    assert.equal(saved.status, "CANCELLED");
    assert.equal(saved.orderStatusHistory.at(-1).remarks, "Changed my mind");
    assert.deepEqual((await moves(order)).map((m) => [m.type, m.qty]), [["SALE", -3], ["RETURN", 3]]);
    assert.equal((await cancel(order)).status, 400, "already cancelled");
  });
  it("two clicks on Cancel put the stock back once", async () => {
    const lamp = await make.product({ qty: 10 });
    const order = await make.order({ lines: [[lamp, 3]] });
    const replies = await Promise.all([cancel(order), cancel(order)]);
    assert.equal(replies.filter((r) => r.status === 200).length, 1);
    assert.equal(await make.stockOf(lamp), 10);
  });
  it("can't be cancelled once the store works on it", async () => {
    for (const status of ["PAID", "PROCESSING", "SHIPPED", "DELIVERED"]) {
      assert.equal((await cancel(await make.order({ status }))).status, 400, status);
    }
  });
  it("can't be cancelled by anyone else, or moved to another status", async () => {
    const order = await make.order();
    for (const other of [await make.customer(), staff, await make.owner()]) assert.equal((await cancel(order, other)).status, 404);
    await cancel(order, order.shopper, { status: "DELIVERED" });
    assert.equal((await make.loadOrder({ id: order.id })).status, "CANCELLED", "this address only ever cancels");
  });
});

describe("the coupon of a cancelled order", () => {
  const usedCount = async (coupon) => (await prisma.coupon.findUnique({ where: { id: coupon.id } })).usedCount;
  const byStore = (order) => save(order, { status: "CANCELLED" });
  it("can be used again, whoever cancelled", async () => {
    for (const how of [cancel, byStore]) {
      const coupon = await make.coupon({ usageLimit: 1, usagePerUser: 1 });
      const order = await make.order({ couponCode: coupon.code });
      assert.equal(await usedCount(coupon), 1);
      assert.equal((await how(order)).status, 200);
      assert.equal(await usedCount(coupon), 0);
      const again = await make.order({ shopper: order.shopper, couponCode: coupon.code });
      assert.equal(again.discount, 100);
      assert.equal((await make.loadOrder({ id: order.id })).couponCode, coupon.code, "the old order still shows it");
    }
  });
  it("is given back once, and only for that order", async () => {
    const coupon = await make.coupon({ usagePerUser: null });
    await make.order({ couponCode: coupon.code });
    const order = await make.order({ couponCode: coupon.code });
    await Promise.all([cancel(order), byStore(order), cancel(order)]);
    assert.equal(await usedCount(coupon), 1);
    await cancel(await make.order());
    assert.equal(await usedCount(coupon), 1);
  });
  it("stays used when the order can't be cancelled any more", async () => {
    const coupon = await make.coupon();
    const order = await make.order({ couponCode: coupon.code, status: "SHIPPED" });
    assert.equal((await byStore(order)).status, 400);
    assert.equal(await usedCount(coupon), 1);
  });
  it("still can't be used after it has expired", async () => {
    const coupon = await make.coupon();
    const order = await make.order({ couponCode: coupon.code });
    await cancel(order);
    await prisma.coupon.update({ where: { id: coupon.id }, data: { endDate: new Date(Date.now() - 1000) } });
    await assert.rejects(make.order({ shopper: order.shopper, couponCode: coupon.code }), /expired/);
  });
});

describe("GET /api/admin/orders", () => {
  const list = async (query) => (await api.get(`/api/admin/orders?${query}`, { as: staff })).data;
  it("finds orders by number, customer, status, total and date", async () => {
    const shopper = await make.customer();
    const where = await make.address(shopper, { firstName: "Zubeida", lastName: "Findme" });
    const small = await make.order({ shopper, address: where, lines: [[await make.product({ price: 100 }), 1]] });
    const big = await make.order({ shopper, address: where, lines: [[await make.product({ price: 9000 }), 1]], status: "SHIPPED" });
    const ids = async (query) => (await list(`customer=Zubeida&${query}`)).orders.map((o) => o.id);
    assert.deepEqual(await ids(""), [big.id, small.id]);
    assert.deepEqual(await ids("status=SHIPPED"), [big.id]);
    assert.deepEqual(await ids("minPrice=5000"), [big.id]);
    assert.deepEqual(await ids("maxPrice=200"), [small.id]);
    assert.deepEqual(await ids("paymentMethod=OTHER"), []);
    assert.deepEqual(await ids("paymentStatus=PENDING&pageSize=1&page=2"), [small.id]);
    const day = (n) => new Date(Date.now() + n * make.DAY).toISOString().slice(0, 10);
    assert.deepEqual(await ids(`from=${day(-1)}&to=${day(1)}`), [big.id, small.id]);
    assert.deepEqual(await ids(`to=${day(-3)}`), []);
    assert.deepEqual((await list(`orderNumber=${small.orderNumber}`)).orders.map((o) => o.id), [small.id]);
  });
  it("counts every status, and refuses unknown ones", async () => {
    const before_ = (await list("")).statusCounts;
    await make.order({ status: "PROCESSING" });
    const { statusCounts } = await list("");
    assert.equal(statusCounts.PROCESSING, before_.PROCESSING + 1);
    assert.deepEqual(Object.keys(statusCounts).length, 6);
    assert.equal((await api.get("/api/admin/orders?status=LOST", { as: staff })).status, 400);
    assert.equal((await api.get("/api/admin/orders?paymentStatus=LOST", { as: staff })).status, 400);
  });
  it("GET /:id shows one order, without the customer's password", async () => {
    const order = await make.order();
    const reply = await api.get(`/api/admin/orders/${order.id}`, { as: staff });
    assert.equal(reply.data.user.email, order.shopper.email);
    assert.doesNotMatch(reply.bytes.toString(), /"password"|\$2b\$/);
    assert.equal((await api.get("/api/admin/orders/999999", { as: staff })).status, 404);
  });
});

describe("PATCH /api/admin/orders/:id", () => {
  it("moves an order forward, never back", async () => {
    const order = await make.order();
    for (const status of ["PAID", "PROCESSING", "SHIPPED"]) assert.equal((await save(order, { status })).data.status, status);
    assert.equal((await save(order, { status: "PAID" })).status, 400);
    assert.equal((await save(order, { status: "LOST" })).status, 400);
    const { orderStatusHistory } = await make.loadOrder({ id: order.id });
    assert.deepEqual(orderStatusHistory.map((h) => h.status), ["PENDING", "PAID", "PROCESSING", "SHIPPED"]);
  });
  it("counts cash as collected on delivery, then the order is final", async () => {
    const order = await make.order({ status: "SHIPPED" });
    const { data } = await save(order, { status: "DELIVERED" });
    assert.equal(data.payment.paymentStatus, "SUCCESS");
    assert.equal((await save(order, { status: "CANCELLED" })).status, 400);
    assert.equal((await save(order, { remark: "note" })).status, 400);
  });
  it("cancels before shipping, with the stock put back once", async () => {
    const lamp = await make.product({ qty: 10 });
    const order = await make.order({ lines: [[lamp, 4]], status: "PROCESSING" });
    const replies = await Promise.all([save(order, { status: "CANCELLED" }), save(order, { status: "CANCELLED" })]);
    assert.equal(replies.filter((r) => r.status === 200).length, 1);
    assert.equal(await make.stockOf(lamp), 10);
    assert.equal((await save(await make.order({ status: "SHIPPED" }), { status: "CANCELLED" })).status, 400);
  });
  it("changes quantities and prices, and moves the stock to match", async () => {
    const lamp = await make.product({ price: 500, qty: 10 });
    const order = await make.order({ lines: [[lamp, 2]] });
    const { id } = order.items[0];
    const more = await save(order, { items: [{ id, qty: 5 }] });
    assert.deepEqual([more.data.subtotal, more.data.grandTotal, more.data.payment.amount], [2500, 2600, 2600]);
    assert.equal(await make.stockOf(lamp), 5);
    const less = await save(order, { items: [{ id, qty: 1, unitPrice: 450 }], shippingCharge: 0, discount: 50 });
    assert.deepEqual([less.data.subtotal, less.data.grandTotal], [450, 400]);
    assert.equal(await make.stockOf(lamp), 9);
    const tooMany = await save(order, { items: [{ id, qty: 11 }] });
    assert.equal(tooMany.status, 400);
    assert.equal(await make.stockOf(lamp), 9);
  });
  it("adds and removes items", async () => {
    const [lamp, vase] = [await make.product({ price: 500 }), await make.product({ price: 300, discountedPrice: 200 })];
    const order = await make.order({ lines: [[lamp, 1]] });
    const both = await save(order, { items: [{ id: order.items[0].id, qty: 1 }, { variantId: vase.id, qty: 2 }] });
    assert.equal(both.data.grandTotal, 500 + 400 + 100);
    assert.equal(await make.stockOf(vase), 8);
    const added = both.data.items.find((i) => i.variantId === vase.id);
    const one = await save(order, { items: [{ id: added.id, qty: 2 }] });
    assert.equal(one.data.items.length, 1);
    assert.deepEqual([await make.stockOf(lamp), await make.stockOf(vase)], [10, 8]);
  });
  it("refuses item changes that make no sense, and changes nothing", async () => {
    const lamp = await make.product();
    const order = await make.order({ lines: [[lamp, 2]] });
    const { id } = order.items[0];
    const other = await make.order();
    const cases = [
      { items: [] }, { items: "all" }, { items: [null] }, { items: [{ id, qty: 0 }] }, { items: [{ id, qty: 1.5 }] }, { items: [{ id, qty: 1 }, { id, qty: 1 }] }, { items: [{ id: other.items[0].id, qty: 1 }] },
      { items: [{ id, qty: 2 }, { variantId: lamp.id, qty: 1 }] }, { items: [{ id, qty: 2, unitPrice: -5 }] }, { items: [{ id, qty: 2 }, { variantId: 999999, qty: 1 }] }, { discount: -1 }, { shippingCharge: 1.5 }, { discount: "abc" }, {},
    ];
    for (const body of cases) assert.equal((await save(order, body)).status, 400, JSON.stringify(body));
    const saved = await make.loadOrder({ id: order.id });
    assert.deepEqual([saved.grandTotal, saved.items.length, saved.items[0].qty], [order.grandTotal, 1, 2]);
    assert.equal(await make.stockOf(lamp), 8);
  });
  it("never lets a discount make the total negative", async () => {
    const order = await make.order({ lines: [[await make.product({ price: 300 }), 1]] });
    const { data } = await save(order, { discount: 5000 });
    assert.deepEqual([data.discount, data.grandTotal], [300, 100]);
  });
  it("keeps items and total once shipped or paid", async () => {
    const shipped = await make.order({ status: "SHIPPED" });
    assert.equal((await save(shipped, { shippingCharge: 0 })).status, 400);
    const paid = await make.order();
    await save(paid, { paymentStatus: "SUCCESS" });
    assert.match((await save(paid, { discount: 10 })).message, /already paid/);
  });
  it("records a cash payment and refund by hand", async () => {
    const order = await make.order();
    assert.equal((await save(order, { paymentStatus: "SUCCESS" })).data.payment.paymentStatus, "SUCCESS");
    const { payment } = (await save(order, { paymentStatus: "REFUNDED" })).data;
    assert.deepEqual([payment.paymentStatus, payment.refundedAmount], ["REFUNDED", order.grandTotal]);
    assert.equal((await save(order, { paymentStatus: "MAYBE" })).status, 400);
  });
  it("saves a note on its own", async () => {
    const order = await make.order();
    const { data } = await save(order, { remark: " Call before delivery " });
    assert.equal(data.orderStatusHistory.at(-1).remarks, "Call before delivery");
  });
  it("PATCH /:id/status changes the status with a note", async () => {
    const order = await make.order();
    const reply = await api.patch(`/api/admin/orders/${order.id}/status`, { as: staff, body: { status: "PROCESSING", remark: "Packing" } });
    assert.equal(reply.data.status, "PROCESSING");
    assert.equal(reply.data.orderStatusHistory.at(-1).remarks, "Packing");
    assert.equal((await api.patch("/api/admin/orders/999999/status", { as: staff, body: { status: "PAID" } })).status, 404);
  });
});

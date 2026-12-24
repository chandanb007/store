const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");

let api, prisma, make, trackingUrl;
before(async () => {
  ({ api, prisma, make } = await startStore());
  ({ trackingUrl } = require("../../src/helpers/trackingLink"));
});
const codeOf = (order) => new URL(trackingUrl(order.orderNumber)).searchParams.get("t");
const byLink = (order, code = codeOf(order), from) => api.get(`/api/tracking/${order.orderNumber}?t=${encodeURIComponent(code)}`, { from });

describe("GET /api/tracking/:orderNumber", () => {
  it("opens with the link on the invoice, without private details", async () => {
    const item = await make.product();
    const order = await make.order({ lines: [[item, 2]] });
    const { status, data, headers } = await byLink(order);
    assert.equal(status, 200);
    assert.deepEqual([data.orderNumber, data.destination, data.payOnDelivery], [order.orderNumber, "Pune, Maharashtra", order.grandTotal]);
    assert.deepEqual(data.items.map((i) => [i.title, i.qty]), [[item.product.title, 2]]);
    assert.doesNotMatch(JSON.stringify(data), /Asha|Rao|9876543210|Lake Road|411001|@example/);
    assert.match(headers.get("cache-control"), /no-store/);
  });
  it("needs the right code for that very order", async () => {
    const [mine, other] = [await make.order(), await make.order()];
    for (const code of ["", "wrong", codeOf(other), `${codeOf(mine)}x`, codeOf(mine).toLowerCase() === codeOf(mine) ? "x" : codeOf(mine).toLowerCase()]) {
      assert.equal((await byLink(mine, code)).status, 404, code);
    }
  });
  it("opens without a code for its customer and order staff only", async () => {
    const order = await make.order();
    const get = async (as) => (await api.get(`/api/tracking/${order.orderNumber}`, { as })).status;
    assert.equal(await get(order.shopper), 200);
    assert.equal(await get(await make.staff("orders")), 200);
    assert.equal(await get(await make.owner()), 200);
    assert.equal(await get(await make.customer()), 404);
    assert.equal(await get(await make.staff("products")), 404);
    assert.equal(await get(undefined), 404);
    assert.equal((await api.get("/api/tracking/NOPE", { as: order.shopper })).status, 404);
  });
  it("shows how far the order is", async () => {
    const done = async (order) => (await byLink(order)).data.steps.filter((s) => s.done).map((s) => s.label);
    assert.deepEqual(await done(await make.order()), ["Order placed"]);
    const shipped = await make.order({ status: "SHIPPED" });
    assert.deepEqual(await done(shipped), ["Order placed", "Confirmed", "Packed", "Shipped"]);
    const delivered = (await byLink(await make.order({ status: "DELIVERED" }))).data;
    assert.ok(delivered.steps.every((s) => s.done));
    assert.equal(delivered.payOnDelivery, 0);
  });
  it("shows a cancelled order as cancelled, with nothing to pay", async () => {
    const { data } = await byLink(await make.order({ status: "CANCELLED" }));
    assert.deepEqual([data.steps.map((s) => s.label), data.payOnDelivery], [["Order placed", "Cancelled"], 0]);
  });
  it("stops someone guessing codes", async () => {
    const order = await make.order();
    const from = "203.0.113.77";
    for (let i = 0; i < 30; i += 1) assert.equal((await byLink(order, `guess-${i}`, from)).status, 404);
    assert.equal((await byLink(order, "guess", from)).status, 429);
    assert.equal((await byLink(order)).status, 200, "others aren't affected");
    assert.ok(await prisma.order.findUnique({ where: { id: order.id } }));
  });
});

const { describe, it, before, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");

describe("/api/cart", () => {
  let api;
  let prisma;
  let make;
  let shopper;
  before(async () => { ({ api, prisma, make } = await startStore()); });
  beforeEach(async () => { shopper = await make.customer(); });

  const add = (variant, qty = 1, as = shopper) => api.post("/api/cart", { as, body: { cartItems: [{ variantId: variant.id ?? variant, qty }] } });
  const cart = async (as = shopper) => (await api.get("/api/cart", { as })).data;
  const apply = (code, as = shopper) => api.post("/api/cart/coupon", { as, body: { code } });

  it("starts empty", async () => {
    const { items, summary } = await cart();
    assert.deepEqual(items, []);
    assert.equal(summary.grandTotal, 0);
  });
  it("adds items at the store's price, whatever the browser says", async () => {
    const lamp = await make.product({ price: 500, discountedPrice: 450 });
    const reply = await add(lamp, 2);
    assert.equal(reply.status, 201);
    assert.deepEqual([reply.data.items[0].unitPrice, reply.data.summary.subTotal, reply.data.summary.grandTotal], [450, 900, 1000]);
    assert.equal((await api.post("/api/cart", { as: shopper, body: { cartItems: [{ variantId: lamp.id, qty: 1, unitPrice: 1 }] } })).status, 400);
  });
  it("adds to a line that is already there, up to the stock", async () => {
    const lamp = await make.product({ qty: 5 });
    await add(lamp, 3);
    assert.equal((await add(lamp, 2)).data.items[0].qty, 5);
    const reply = await add(lamp, 1);
    assert.equal(reply.status, 400);
    assert.match(reply.message, /Only 5 of/);
    assert.equal((await cart()).items[0].qty, 5);
  });
  it("adds all of several items, or none", async () => {
    const [good, soldOut] = [await make.product(), await make.product({ qty: 0 })];
    const reply = await api.post("/api/cart", { as: shopper, body: { cartItems: [{ variantId: good.id, qty: 1 }, { variantId: soldOut.id, qty: 1 }] } });
    assert.equal(reply.status, 400);
    assert.equal((await cart()).items.length, 0);
  });
  it("refuses quantities that make no sense", async () => {
    const lamp = await make.product({ qty: 500 });
    for (const qty of [0, -1, 1.5, 100, "many", null]) assert.equal((await add(lamp, qty)).status, 400, String(qty));
    await add(lamp, 60);
    assert.equal((await add(lamp, 40)).status, 400, "99 of one item, in total");
  });
  it("refuses what can't be bought", async () => {
    assert.equal((await add(999999)).status, 404);
    assert.equal((await add(await make.product({ qty: 0 }))).status, 400);
    assert.equal((await add(await make.product({ enabled: false }))).status, 400);
    assert.equal((await add(await make.product({ variant: { isEnabled: false } }))).status, 400);
    assert.equal((await add(await make.product({ deletedAt: new Date() }))).status, 400);
  });
  it("two clicks at once can't put in more than the stock", async () => {
    const lamp = await make.product({ qty: 5 });
    await add(await make.product());
    const replies = await Promise.all([add(lamp, 4), add(lamp, 4)]);
    assert.deepEqual(replies.map((r) => r.status).sort(), [201, 400]);
    assert.equal((await cart()).items.find((i) => i.variant.id === lamp.id).qty, 4);
  });
  it("PATCH changes a quantity, within the stock", async () => {
    const lamp = await make.product({ qty: 5, price: 200 });
    const { items: [{ id }] } = (await add(lamp)).data;
    const patch = (qty, as = shopper) => api.patch(`/api/cart/${id}`, { as, body: { qty } });
    assert.equal((await patch(4)).data.summary.subTotal, 800);
    assert.equal((await patch(6)).status, 400);
    assert.equal((await patch(0)).status, 400);
    assert.equal((await cart()).items[0].qty, 4);
  });
  it("DELETE removes one item, or all", async () => {
    await add(await make.product());
    await add(await make.product());
    const { items } = await cart();
    const reply = await api.delete(`/api/cart/${items[0].id}`, { as: shopper });
    assert.deepEqual(reply.data.items.map((i) => i.id), [items[1].id]);
    assert.equal((await api.delete("/api/cart", { as: shopper })).status, 200);
    assert.equal((await cart()).items.length, 0);
  });
  it("can't be touched by anyone else", async () => {
    const { items: [{ id }] } = (await add(await make.product())).data;
    const other = await make.customer();
    assert.equal((await api.patch(`/api/cart/${id}`, { as: other, body: { qty: 2 } })).status, 404);
    assert.equal((await api.delete(`/api/cart/${id}`, { as: other })).status, 400);
    assert.equal((await cart(other)).items.length, 0);
    assert.equal((await cart()).items[0].qty, 1);
  });
  it("shows what changed since an item was added", async () => {
    const lamp = await make.product({ price: 500, qty: 5 });
    await add(lamp, 3);
    await prisma.productVariant.update({ where: { id: lamp.id }, data: { price: 700, qty: 1 } });
    const { items, summary } = await cart();
    assert.equal(items[0].unitPrice, 700);
    assert.equal(items[0].issue, "Only 1 left");
    assert.equal(summary.hasIssues, true);
  });

  describe("coupons", () => {
    beforeEach(async () => { await add(await make.product({ price: 1000 })); });

    it("takes the discount off, however the code is typed", async () => {
      const { code } = await make.coupon({ discountValue: 150 });
      const reply = await apply(`  ${code.toLowerCase()} `);
      assert.equal(reply.status, 200);
      assert.deepEqual([reply.data.summary.discount, reply.data.summary.grandTotal], [150, 950]);
      assert.equal((await cart()).summary.coupon.code, code, "still there later");
    });
    it("refuses one that can't be used, and says why", async () => {
      const day = make.DAY;
      const cases = [
        [{ isEnabled: false }, /disabled/], [{ startDate: new Date(Date.now() + day / 2) }, /not active yet/], [{ endDate: new Date(Date.now() - 1000) }, /expired/],
        [{ usageLimit: 1, usedCount: 1 }, /limit reached/], [{ minimumAmount: 1001 }, /at least ₹1,001/],
      ];
      for (const [values, message] of cases) {
        const reply = await apply((await make.coupon(values)).code);
        assert.equal(reply.status, 400);
        assert.match(reply.message, message);
      }
      assert.equal((await apply("NO-SUCH-CODE")).status, 400);
      assert.equal((await cart()).summary.coupon, null);
    });
    it("only works for the customers it was made for", async () => {
      const lucky = await make.customer();
      await add(await make.product(), 1, lucky);
      const { code } = await make.coupon({ assignments: { create: { userId: lucky.id } } });
      assert.equal((await apply(code)).status, 403);
      assert.equal((await apply(code, lucky)).status, 200);
    });
    it("counts how often a customer has used it", async () => {
      const once = await make.coupon({ usagePerUser: 1 });
      const twice = await make.coupon({ usagePerUser: 2 });
      const free = await make.coupon({ usagePerUser: null });
      for (const { code } of [once, twice, free]) await make.order({ shopper, couponCode: code });
      await add(await make.product());
      assert.match((await apply(once.code)).message, /already used/);
      assert.equal((await apply(twice.code)).status, 200);
      assert.equal((await apply(free.code)).status, 200);
    });
    it("can be taken off again", async () => {
      await apply((await make.coupon()).code);
      const reply = await api.delete("/api/cart/coupon", { as: shopper });
      assert.equal(reply.data.summary.grandTotal, 1100);
      assert.equal((await api.delete("/api/cart/coupon", { as: shopper })).status, 400);
    });
  });
});

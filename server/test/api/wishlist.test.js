const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");

let api, prisma, make;
before(async () => { ({ api, prisma, make } = await startStore()); });
const add = (shopper, ...variants) => api.post("/api/wishlist", { as: shopper, body: { variantIds: variants.map((v) => v.id ?? v) } });
const list = async (shopper) => (await api.get("/api/wishlist", { as: shopper })).data;

describe("/api/wishlist", () => {
  it("is empty at first", async () => assert.deepEqual(await list(await make.customer()), []));
  it("saves options, newest first, with today's price and stock", async () => {
    const shopper = await make.customer();
    const [lamp, vase] = [await make.product({ price: 900, discountedPrice: 700, qty: 4 }), await make.product()];
    assert.equal((await add(shopper, lamp)).status, 200);
    const reply = await add(shopper, vase);
    assert.deepEqual(reply.data.map((i) => i.variantId), [vase.id, lamp.id]);
    await prisma.productVariant.update({ where: { id: lamp.id }, data: { discountedPrice: 650, qty: 0 } });
    const saved = (await list(shopper))[1];
    assert.deepEqual([saved.title, saved.price, saved.discountedPrice, saved.qty, saved.available], [lamp.product.title, 900, 650, 0, true]);
  });
  it("saves the same thing once, even with a double click", async () => {
    const shopper = await make.customer();
    const lamp = await make.product();
    const replies = await Promise.all([add(shopper, lamp), add(shopper, lamp), add(shopper, lamp, lamp)]);
    assert.deepEqual(replies.map((r) => r.status), [200, 200, 200]);
    assert.equal((await list(shopper)).length, 1);
  });
  it("saves only what the store sells", async () => {
    const shopper = await make.customer();
    const category = await make.category({ isEnabled: false });
    const gone = [
      await make.product({ enabled: false }), await make.product({ deletedAt: new Date() }), await make.product({ categoryId: category.id }),
      await make.product({ variant: { isEnabled: false } }), await make.product({ variant: { deletedAt: new Date() } }), 999999,
    ];
    for (const variant of gone) assert.equal((await add(shopper, variant)).status, 404);
    const good = await make.product();
    assert.deepEqual((await add(shopper, ...gone, good)).data.map((i) => i.variantId), [good.id], "the rest is still saved");
  });
  it("keeps showing something that is no longer sold, as unavailable", async () => {
    const shopper = await make.customer();
    const lamp = await make.product();
    await add(shopper, lamp);
    await prisma.product.update({ where: { id: lamp.product.id }, data: { isEnabled: false } });
    assert.deepEqual((await list(shopper)).map((i) => i.available), [false]);
  });
  it("removes one, and only from your own list", async () => {
    const [asha, ravi] = [await make.customer(), await make.customer()];
    const lamp = await make.product();
    await add(asha, lamp);
    await add(ravi, lamp);
    const remove = () => api.delete(`/api/wishlist/${lamp.id}`, { as: asha });
    assert.deepEqual((await remove()).data, []);
    assert.equal((await remove()).status, 200, "removing it again is fine");
    assert.equal((await list(ravi)).length, 1);
  });
  it("holds up to 200", async () => {
    const shopper = await make.customer();
    const { product } = await make.product();
    await prisma.productVariant.createMany({ data: Array.from({ length: 201 }, (_, i) => ({ productId: product.id, sku: `MANY-${i}`, price: 10, qty: 1 })) });
    const all = await prisma.productVariant.findMany({ where: { sku: { startsWith: "MANY-" } } });
    assert.equal((await add(shopper, ...all.slice(0, 200))).data.length, 200);
    const reply = await add(shopper, all[200]);
    assert.equal(reply.status, 400);
    assert.match(reply.message, /up to 200/);
    assert.equal((await list(shopper)).length, 200);
  });
  it("refuses requests that make no sense", async () => {
    const shopper = await make.customer();
    for (const variantIds of [undefined, [], ["abc"], [-1], [1.5], "1", Array(201).fill(1)]) {
      assert.equal((await api.post("/api/wishlist", { as: shopper, body: { variantIds } })).status, 400, JSON.stringify(variantIds));
    }
    for (const id of ["abc", "0", "1.5"]) assert.equal((await api.delete(`/api/wishlist/${id}`, { as: shopper })).status, 400, id);
  });
  it("answers sensibly for numbers too large to be an id", async () => {
    const shopper = await make.customer();
    const id = 99999999999;
    assert.ok((await add(shopper, id)).status < 500);
    assert.ok((await api.delete(`/api/wishlist/${id}`, { as: shopper })).status < 500);
    assert.ok((await api.get(`/api/wishlist/details?variantIds=${id}`)).status < 500);
  });
});

describe("GET /api/wishlist/details", () => {
  it("gives a signed-out shopper current details, without what isn't sold", async () => {
    const [lamp, hidden] = [await make.product({ price: 500 }), await make.product({ enabled: false })];
    const { status, data } = await api.get(`/api/wishlist/details?variantIds=${lamp.id},${hidden.id},999999`);
    assert.equal(status, 200);
    assert.deepEqual(data.map((i) => [i.variantId, i.price, i.addedAt]), [[lamp.id, 500, null]]);
    assert.deepEqual((await api.get("/api/wishlist/details")).data, []);
    assert.equal((await api.get("/api/wishlist/details?variantIds=1,x")).status, 400);
  });
});

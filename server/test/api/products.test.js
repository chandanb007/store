const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");
const { form } = require("../helpers/forms");

const ADMIN = "/api/admin/product";
let api, prisma, make, staff, category;
before(async () => {
  ({ api, prisma, make } = await startStore());
  staff = await make.staff("products");
  category = await make.category();
});
let count = 0;
const fields = (values = {}) => { count += 1; return { title: `New product ${count}`, description: "Nice", categoryId: category.id, variants: [{ price: 500, qty: 3 }], ...values }; };
const create = (values) => api.post(ADMIN, { as: staff, form: form(fields(values)) });
const get = async (id) => (await api.get(`${ADMIN}/${id}`, { as: staff })).data;
/** Saves the edit form: the product as it is, with changes. */
const save = async (id, change = {}) => {
  const now = await get(id);
  const variants = now.variants.map((v) => ({
    id: v.id, sku: v.sku, price: v.price, discountedPrice: v.discountedPrice, qty: v.qty, qtyWas: v.qty,
    attributes: v.variantValues.map((x) => ({ variantType: x.value.variantType.name, variantValue: x.value.value })),
  }));
  const body = { title: now.title, description: now.description, categoryId: now.categoryId, isEnabled: now.isEnabled, variants };
  return api.post(`${ADMIN}/${id}`, { as: staff, form: form({ ...body, ...(typeof change === "function" ? change(body) : change) }) });
};
const size = (value) => [{ variantType: "Size", variantValue: value }];
const variantRow = (id) => prisma.productVariant.findUnique({ where: { id } });

describe("adding a product", () => {
  it("saves it with its options and makes the codes", async () => {
    const reply = await create({
      title: "Cotton Shirt", gstRate: 5, hsnCode: "6109",
      variants: [
        { price: 900, discountedPrice: 700, qty: 4, attributes: [{ variantType: "Color", variantValue: "Red" }, ...size("M")] },
        { price: 950, discountedPrice: "", qty: 0, sku: "MY-CODE", attributes: [{ variantType: "Color", variantValue: "Blue" }, ...size("M")] },
      ],
    });
    assert.equal(reply.status, 201);
    const saved = await get(reply.data.id);
    assert.deepEqual([saved.slug, saved.isEnabled, saved.gstRate, saved.hsnCode, saved.totalStock], ["cotton-shirt", true, 5, "6109", 4]);
    assert.deepEqual(saved.variants.map((v) => [v.sku, v.price, v.discountedPrice, v.qty]), [["COTTON-SHIRT-RED-M", 900, 700, 4], ["MY-CODE", 950, null, 0]]);
    assert.deepEqual(saved.variants[0].variantValues.map((v) => `${v.value.variantType.name}: ${v.value.value}`), ["Color: Red", "Size: M"]);
  });
  it("refuses what can't be sold, and saves nothing", async () => {
    const before = await prisma.product.count();
    const one = (values) => ({ variants: [{ price: 500, qty: 3, ...values }] });
    const cases = [
      { title: "" }, { title: "x" }, { title: "!!!" }, { title: "x".repeat(201) }, { description: "x".repeat(5001) }, { categoryId: "" }, { categoryId: 999999 },
      { gstRate: 7 }, { hsnCode: "12345" }, { isEnabled: "maybe" }, { variants: [] }, { variants: "nonsense" }, { variants: [null] },
      one({ price: 0 }), one({ price: 10.5 }), one({ price: "" }), one({ price: 10000001 }), one({ qty: -1 }), one({ qty: 1.5 }), one({ qty: 1000001 }),
      one({ discountedPrice: 501 }), one({ discountedPrice: 0 }), one({ sku: "x".repeat(101) }), one({ attributes: "Size" }), one({ attributes: [{ variantType: "Size" }] }),
      one({ attributes: [...size("S"), ...size("M")] }),
      { variants: [{ price: 1, qty: 1, attributes: size("S") }, { price: 1, qty: 1, attributes: size("s") }] },
      { variants: [{ price: 1, qty: 1 }, { price: 1, qty: 1 }] },
      { variants: [{ price: 1, qty: 1, sku: "same", attributes: size("S") }, { price: 1, qty: 1, sku: "SAME", attributes: size("M") }] },
      { variants: Array.from({ length: 101 }, (_, i) => ({ price: 1, qty: 1, attributes: size(`S${i}`) })) },
    ];
    for (const values of cases) {
      const reply = await create(values);
      assert.equal(reply.status, 400, JSON.stringify(values).slice(0, 120));
      assert.ok(reply.message);
    }
    assert.equal(await prisma.product.count(), before);
  });
  it("keeps names, codes and web addresses apart", async () => {
    await create({ title: "Tea set", variants: [{ price: 1, qty: 1, sku: "TEA-1" }] });
    assert.match((await create({ title: "Tea set" })).message, /already have/);
    assert.equal((await get((await create({ title: "Tea-set" })).data.id)).slug, "tea-set-2");
    assert.match((await create({ variants: [{ price: 1, qty: 1, sku: "TEA-1" }] })).message, /already used by "Tea set"/);
    const gone = (await create({ title: "Old lamp" })).data.id;
    await api.delete(`${ADMIN}/${gone}`, { as: staff });
    assert.match((await create({ title: "Old lamp" })).message, /Restore it/);
  });
  it("adds it once on a double click", async () => {
    const values = fields();
    const replies = await Promise.all([1, 2, 3].map(() => api.post(ADMIN, { as: staff, form: form(values) })));
    assert.deepEqual(replies.map((r) => r.status).sort(), [201, 400, 400]);
    assert.equal(await prisma.product.count({ where: { title: values.title } }), 1);
  });
  it("treats Red and red as the same colour", async () => {
    const color = (variantValue) => ({ variants: [{ price: 1, qty: 1, attributes: [{ variantType: "Shade", variantValue }] }] });
    await create(color("Teal"));
    await create({ variants: [{ price: 1, qty: 1, attributes: [{ variantType: "SHADE", variantValue: "TEAL" }] }] });
    const options = (await api.get(`${ADMIN}/options`, { as: staff })).data;
    assert.deepEqual(options.filter((o) => /shade/i.test(o.name)), [{ name: "Shade", values: ["Teal"] }]);
  });
});

describe("editing a product", () => {
  it("saves the fields, and the web address follows a new name only", async () => {
    const { id } = (await create({ title: "Brass lamp" })).data;
    assert.equal((await save(id, { description: "Shiny", isEnabled: false })).status, 200);
    let now = await get(id);
    assert.deepEqual([now.description, now.isEnabled, now.slug], ["Shiny", false, "brass-lamp"]);
    await save(id, { title: "Copper lamp" });
    now = await get(id);
    assert.deepEqual([now.title, now.slug, now.isEnabled], ["Copper lamp", "copper-lamp", false]);
  });
  it("leaves GST alone when it isn't sent, and clears it when empty", async () => {
    const { id } = (await create({ gstRate: 18, hsnCode: "9405" })).data;
    await save(id);
    assert.deepEqual([(await get(id)).gstRate, (await get(id)).hsnCode], [18, "9405"]);
    await save(id, { gstRate: "", hsnCode: "" });
    assert.deepEqual([(await get(id)).gstRate, (await get(id)).hsnCode], [null, null]);
  });
  it("adds an option, changes one and removes one", async () => {
    const { id } = (await create({ variants: [{ price: 100, qty: 1, attributes: size("S") }, { price: 100, qty: 1, attributes: size("M") }] })).data;
    const [small, medium] = (await get(id)).variants;
    const reply = await save(id, ({ variants }) => ({
      variants: [{ ...variants[0], price: 150, attributes: size("XS") }, { price: 200, qty: 7, attributes: size("L") }], deletedVariantIds: [medium.id],
    }));
    assert.equal(reply.status, 200);
    const now = (await get(id)).variants;
    assert.deepEqual(now.map((v) => [v.variantValues[0].value.value, v.price, v.qty]), [["XS", 150, 1], ["L", 200, 7]]);
    assert.equal(now[0].id, small.id);
    assert.equal(await variantRow(medium.id), null, "never sold, so really gone");
  });
  it("keeps an option that was sold, for its orders, and takes it out of carts and wishlists", async () => {
    const { id } = (await create({ variants: [{ price: 100, qty: 5, sku: "SOLD-S", attributes: size("S") }, { price: 100, qty: 5, attributes: size("M") }] })).data;
    const sold = (await get(id)).variants[0];
    const order = await make.order({ lines: [[sold, 1]] });
    const other = await make.customer();
    await make.fillCart(other, [[sold, 1]]);
    await api.post("/api/wishlist", { as: other, body: { variantIds: [sold.id] } });

    assert.equal((await save(id, ({ variants }) => ({ variants: variants.slice(1), deletedVariantIds: [sold.id] }))).status, 200);
    assert.ok((await variantRow(sold.id)).deletedAt);
    assert.equal((await get(id)).variants.length, 1);
    assert.equal((await make.loadOrder({ id: order.id })).items[0].variantId, sold.id);
    assert.equal(await prisma.cartItem.count({ where: { variantId: sold.id } }), 0);
    assert.equal(await prisma.wishListItem.count({ where: { productVariantId: sold.id } }), 0);
    // Its code is free for a new option.
    const again = await save(id, ({ variants }) => ({ variants: [...variants, { price: 90, qty: 1, sku: "SOLD-S", attributes: size("S") }] }));
    assert.equal(again.status, 200, again.message);
  });
  it("counts what was sold while the form was open", async () => {
    const { id } = (await create({ variants: [{ price: 100, qty: 10 }] })).data;
    const [variant] = (await get(id)).variants;
    await make.order({ lines: [[variant, 3]] });
    // The form still shows 10, and the admin adds 5.
    await save(id, ({ variants }) => ({ variants: [{ ...variants[0], qty: 15, qtyWas: 10 }] }));
    assert.equal(await make.stockOf(variant), 12);
    await save(id, ({ variants }) => ({ variants: [{ ...variants[0], qty: 10, qtyWas: 10 }] }));
    assert.equal(await make.stockOf(variant), 12, "untouched stock isn't changed");
    const history = (await api.get(`${ADMIN}/${id}/inventory`, { as: staff })).data;
    assert.deepEqual(history.map((h) => [h.type, h.qty]).sort(), [["ADJUSTMENT", 5], ["SALE", -3]]);
  });
  it("refuses changes that would break it, and changes nothing", async () => {
    const { id } = (await create({ title: "Steady" })).data;
    const other = await make.product();
    const [own] = (await get(id)).variants;
    const cases = [
      { title: other.product.title }, { categoryId: 999999 }, { variants: [], deletedVariantIds: [own.id] }, { variants: [{ ...own, id: other.id, attributes: [] }] },
      { variants: [{ id: own.id, price: 100, qty: 1, sku: other.sku }] }, { variants: [{ id: own.id, price: -5, qty: 1 }] },
    ];
    for (const change of cases) assert.equal((await save(id, { description: "Changed", ...change })).status, 400, JSON.stringify(change).slice(0, 100));
    const foreign = await save(id, { variants: [{ id: other.id, price: 1, qty: 1 }] });
    assert.deepEqual([foreign.status, /does not belong/.test(foreign.message)], [400, true]);
    const now = await get(id);
    assert.deepEqual([now.title, now.description, now.variants.length, now.variants[0].price], ["Steady", "Nice", 1, 500]);
    assert.equal((await variantRow(other.id)).price, 1000);
  });
  it("can't remove another product's option", async () => {
    const { id } = (await create()).data;
    const other = await make.product();
    await save(id, { deletedVariantIds: [other.id] });
    assert.equal((await variantRow(other.id)).deletedAt, null);
  });
});

describe("quick changes from the list", () => {
  const quick = (id, body) => api.post(`${ADMIN}/${id}/quick`, { as: staff, body });
  it("changes price, stock and visibility", async () => {
    const item = await make.product({ qty: 5 });
    const reply = await quick(item.product.id, { isEnabled: false, variants: [{ id: item.id, price: 800, discountedPrice: 600, qty: 9, qtyWas: 5 }] });
    assert.equal(reply.status, 200);
    assert.deepEqual([reply.data.isEnabled, reply.data.variants[0].price, reply.data.variants[0].discountedPrice, reply.data.variants[0].qty], [false, 800, 600, 9]);
    assert.equal(reply.data.variants[0].sku, item.sku);
  });
  it("refuses bad values, deleted products and other products' options", async () => {
    const [item, other, gone] = [await make.product(), await make.product(), await make.product({ deletedAt: new Date() })];
    const line = { id: item.id, price: 800, qty: 9 };
    for (const body of [{ isEnabled: "no" }, { variants: [{ ...line, price: 0 }] }, { isEnabled: false, variants: [{ ...line, id: other.id }] }, { variants: "x" }]) {
      assert.equal((await quick(item.product.id, body)).status, 400, JSON.stringify(body));
    }
    assert.equal((await get(item.product.id)).isEnabled, true, "all or nothing");
    assert.equal((await quick(gone.product.id, { isEnabled: true })).status, 400);
    assert.equal((await quick(999999, { isEnabled: true })).status, 404);
  });
  it("shows, hides and deletes several at once", async () => {
    const items = [await make.product(), await make.product(), await make.product({ deletedAt: new Date(), enabled: false })];
    const ids = items.map((i) => i.product.id);
    const bulk = (action, list = ids) => api.post(`${ADMIN}/bulk`, { as: staff, body: { ids: list, action } });
    const states = async () => (await prisma.product.findMany({ where: { id: { in: ids } }, orderBy: { id: "asc" } })).map((p) => (p.deletedAt ? "deleted" : p.isEnabled ? "shown" : "hidden"));
    assert.equal((await bulk("hide")).data.count, 2);
    assert.deepEqual(await states(), ["hidden", "hidden", "deleted"]);
    await bulk("show");
    assert.deepEqual(await states(), ["shown", "shown", "deleted"], "a deleted one isn't brought back");
    await bulk("delete", [ids[0], ids[0]]);
    assert.deepEqual(await states(), ["deleted", "shown", "deleted"]);
    for (const [action, list] of [["explode", ids], ["constructor", ids], ["hide", []], ["hide", ["1"]], ["hide", [-1]], ["hide", Array.from({ length: 101 }, (_, i) => i + 1)], ["hide", "all"]]) {
      assert.equal((await bulk(action, list)).status, 400, `${action} ${String(list).slice(0, 20)}`);
    }
  });
});

describe("deleting and restoring", () => {
  it("takes it out of the store and brings it back with everything", async () => {
    const item = await make.product({ qty: 6 });
    const url = `${ADMIN}/${item.product.id}`;
    const status = async () => (await api.get(`/api/product/${item.product.slug}`)).status;
    assert.equal(await status(), 200);
    assert.equal((await api.delete(url, { as: staff })).status, 200);
    assert.equal(await status(), 404);
    assert.equal((await api.put(`${url}/restore`, { as: staff })).status, 200);
    assert.equal(await status(), 200);
    assert.equal(await make.stockOf(item), 6);
    assert.equal((await api.delete(`${ADMIN}/999999`, { as: staff })).status, 404);
    assert.equal((await api.put(`${ADMIN}/999999/restore`, { as: staff })).status, 404);
    assert.equal((await api.get(`${ADMIN}/999999`, { as: staff })).status, 404);
  });
});

describe("the admin's list", () => {
  it("filters by status, stock, price, category, name and code", async () => {
    const shelf = await make.category();
    const add = (title, values) => make.product({ categoryId: shelf.id, title, slug: title.toLowerCase(), ...values });
    await add("Active", { price: 100, qty: 50, variant: { sku: "FIND-ME-7" } });
    await add("Hidden", { price: 200, qty: 5, enabled: false });
    await add("Empty", { price: 300, qty: 0 });
    await add("Deleted", { deletedAt: new Date() });
    const list = async (query) => (await api.get(`${ADMIN}?category=${shelf.id}&sort=name_asc&${query}`, { as: staff })).data.products.map((p) => p.title);
    assert.deepEqual(await list(""), ["Active", "Empty", "Hidden"]);
    assert.deepEqual(await list("status=active"), ["Active", "Empty"]);
    assert.deepEqual(await list("status=inactive"), ["Hidden"]);
    assert.deepEqual(await list("status=deleted"), ["Deleted"]);
    assert.deepEqual(await list("stock=low"), ["Hidden"]);
    assert.deepEqual(await list("stock=out"), ["Empty"]);
    assert.deepEqual(await list("minPrice=150&maxPrice=250"), ["Hidden"]);
    assert.deepEqual(await list("search=find-me"), ["Active"]);
  });
});

describe("the shop", () => {
  const shop = async (query) => (await api.get(`/api/product?${query}`)).data;
  it("shows only what can be bought, without the store's own fields", async () => {
    const shelf = await make.category();
    const hiddenShelf = await make.category({ isEnabled: false });
    const good = await make.product({ categoryId: shelf.id, gstRate: 5 });
    await make.product({ categoryId: shelf.id, enabled: false });
    await make.product({ categoryId: shelf.id, deletedAt: new Date() });
    await make.product({ categoryId: hiddenShelf.id });
    const data = await shop(`category=${shelf.id}`);
    assert.deepEqual(data.products.map((p) => p.id), [good.product.id]);
    assert.equal(data.pagination.total, 1);
    assert.equal((await shop(`category=${hiddenShelf.id}`)).products.length, 0);
    assert.ok(!data.categories.some((c) => c.id === hiddenShelf.id));
    for (const field of ["gstRate", "hsnCode", "isEnabled", "deletedAt"]) assert.ok(!(field in data.products[0]), field);
  });
  it("sorts and filters by the price people pay", async () => {
    const shelf = await make.category();
    const add = (title, price, discountedPrice) => make.product({ categoryId: shelf.id, title, slug: title.toLowerCase(), price, discountedPrice });
    await add("Reduced", 1000, 200);
    await add("Middle", 500);
    await add("Dear", 900);
    const names = async (query) => (await shop(`category=${shelf.id}&${query}`)).products.map((p) => p.title);
    assert.deepEqual(await names("sort=price-low"), ["Reduced", "Middle", "Dear"]);
    assert.deepEqual(await names("sort=price-high"), ["Dear", "Middle", "Reduced"]);
    assert.deepEqual(await names("sort=nonsense"), ["Dear", "Middle", "Reduced"]);
    assert.deepEqual(await names("maxPrice=500&sort=price-low"), ["Reduced", "Middle"]);
    assert.deepEqual(await names("minPrice=600"), ["Dear"]);
    assert.deepEqual(await names("search=midd"), ["Middle"]);
    assert.deepEqual(await names("sort=price-low&pageSize=1&page=2"), ["Middle"]);
    assert.deepEqual((await shop(`category=${encodeURIComponent(shelf.name.toUpperCase())}`)).products.length, 3, "older links use the name");
    assert.equal((await shop(`category=${shelf.id}&minPrice=600`)).categories.find((c) => c.id === shelf.id).count, 1);
  });
  it("leaves out options that are switched off, their prices and their stock", async () => {
    const item = await make.product({ price: 500, qty: 2 });
    await prisma.productVariant.create({ data: { productId: item.product.id, sku: "OFF-1", price: 100, discountedPrice: 50, qty: 40, isEnabled: false } });
    const { data } = await api.get(`/api/product/${item.product.id}`);
    assert.deepEqual(data.variants.map((v) => v.id), [item.id]);
    assert.deepEqual([Number(data.minPrice), Number(data.maxPrice), data.minDiscountPrice, data.totalStock], [500, 500, null, 2]);
  });
  it("opens a product by its web address or number", async () => {
    const item = await make.product();
    assert.equal((await api.get(`/api/product/${item.product.slug}`)).data.id, item.product.id);
    assert.equal((await api.get(`/api/product/${item.product.id}`)).data.id, item.product.id);
    for (const key of ["nothing-here", "999999", "99999999999999999999", "%00", "0"]) assert.equal((await api.get(`/api/product/${key}`)).status, 404, key);
  });
  it("copes with odd addresses", async () => {
    for (const query of ["page=abc&pageSize=-5", "page=1e30", "minPrice=abc&maxPrice=1e99", "search=a&search=b", "sort=constructor", "category=x&category=y", "search=%25%27%22"]) {
      assert.equal((await api.get(`/api/product?${query}`)).status, 200, query);
      assert.equal((await api.get(`${ADMIN}?${query}`, { as: staff })).status, 200, `admin ${query}`);
    }
  });
});

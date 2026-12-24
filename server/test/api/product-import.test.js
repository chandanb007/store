const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");
const { form } = require("../helpers/forms");

const ADMIN = "/api/admin/product";
let api, prisma, make, staff, shelf;
before(async () => {
  ({ api, prisma, make } = await startStore());
  staff = await make.staff("products");
  shelf = await make.category({ name: "Kitchen", slug: "kitchen" });
});
const TITLES = ["Product name", "Category", "Price", "Sale price", "Stock", "SKU", "Size"];
const send = (where, grid, extra = {}) => api.post(`${ADMIN}/import${where}`, { as: staff, form: form({ grid, ...extra }) });
const check = (grid, extra) => send("/check", grid, extra);
const run = (grid, extra) => send("", grid, extra);
const sheet = (...rows) => [TITLES, ...rows];
const find = (title) => prisma.product.findUnique({ where: { title }, include: { variants: { where: { deletedAt: null }, orderBy: { id: "asc" } }, category: true } });
const problems = (reply) => reply.data.products.flatMap((p) => p.errors.map((e) => `${e.line}: ${e.text}`));

describe("a sheet of new products", () => {
  it("is checked without changing anything, then imported", async () => {
    const rows = sheet(["Steel pan", "Kitchen", "₹1,299.00", "999", "5", "PAN-1", ""], ["Mug", "kitchen", 250, "", 10, "", "Small"], ["", "", 300, "", 4, "", "Large"], ["Basket", "Storage", 80, "", 0, "", ""]);
    const plan = await check(rows);
    assert.equal(plan.status, 200);
    assert.deepEqual(plan.data.products.map((p) => [p.name, p.action, p.options, p.stock, p.newCategory]), [["Steel pan", "create", 1, 5, null], ["Mug", "create", 2, 14, null], ["Basket", "create", 1, 0, "Storage"]]);
    assert.deepEqual([await find("Steel pan"), await prisma.category.count({ where: { name: "Storage" } })], [null, 0]);

    const done = await run(rows);
    assert.deepEqual(done.data.products.map((p) => p.action), ["create", "create", "create"]);
    const pan = await find("Steel pan");
    assert.deepEqual([pan.categoryId, pan.isEnabled, pan.variants.map((v) => [v.sku, v.price, v.discountedPrice, v.qty])], [shelf.id, true, [["PAN-1", 1299, 999, 5]]]);
    assert.deepEqual((await find("Mug")).variants.map((v) => [v.sku, v.price]), [["MUG-SMALL", 250], ["MUG-LARGE", 300]]);
    assert.deepEqual([(await find("Basket")).category.name, (await find("Basket")).category.isEnabled], ["Storage", true]);
    assert.deepEqual((await run(rows)).data.products.map((p) => p.action), ["same", "same", "same"], "importing it again changes nothing");
    assert.equal((await find("Steel pan")).variants[0].qty, 5);
  });
  it("may have a heading, other column names and unknown columns", async () => {
    const reply = await run([["My price list"], [], ["Item", "Category", "MRP", "Qty", "Colour", "Supplier", "HSN", "GST %", "Show in store"], ["Vase", "Kitchen", "500", "2", "Blue", "Ram", "6911", "12%", "No"]]);
    assert.equal(reply.data.products[0].action, "create");
    const vase = await prisma.product.findUnique({ where: { title: "Vase" }, include: { variants: { include: { variantValues: { include: { value: { include: { variantType: true } } } } } } } });
    assert.deepEqual([vase.isEnabled, vase.gstRate, vase.hsnCode, vase.variants[0].price, vase.variants[0].qty], [false, 12, "6911", 500, 2]);
    assert.deepEqual(vase.variants[0].variantValues.map((v) => [v.value.variantType.name, v.value.value]), [["Color", "Blue"]]);
    assert.deepEqual((await check([["My price list"], ["Item", "Category", "MRP", "Qty", "Supplier"], ["Pot", "Kitchen", "5", "2", "Ram"]])).data.ignored, ["Supplier"]);
  });
  it("says which line is wrong", async () => {
    const reply = await check(sheet(
      ["Bad price", "Kitchen", "abc", "", "1", "", ""], ["No price", "Kitchen", "", "", "1", "", ""], ["Sale above", "Kitchen", "10", "20", "1", "", ""], ["Half", "Kitchen", "10.5", "", "1", "", ""],
      ["No category", "", "10", "", "1", "", ""], ["No stock", "Kitchen", "10", "", "", "", ""], ["", "", "", "", "", "WHO-1", ""],
      ["Twin A", "Kitchen", "10", "", "1", "DUP", ""], ["Twin B", "Kitchen", "10", "", "1", "dup", ""], ["Twice", "Kitchen", "10", "", "1", "", "S"], ["Twice", "Kitchen", "10", "", "1", "", "s"],
    ));
    const text = problems(reply);
    for (const wanted of [/^2: Price "abc"/, /^3: Enter a price/, /^4: The sale price/, /^5: Price "10.5"/, /^6: Enter a category/, /^7: Enter the stock/, /^8: SKU WHO-1 isn't/, /^10: SKU dup is also on line 9/, /^12: s is also on line 11/i]) {
      assert.ok(text.some((t) => wanted.test(t)), `${wanted} in ${text.join(" | ")}`);
    }
  });
  it("imports the good ones when others are wrong", async () => {
    const reply = await run(sheet(["Fine one", "Kitchen", "10", "", "1", "", ""], ["Wrong one", "Kitchen", "0", "", "1", "", ""]));
    assert.deepEqual(reply.data.products.map((p) => p.action), ["create", "error"]);
    assert.ok(await find("Fine one"));
    assert.equal(await find("Wrong one"), null);
  });
  it("sent twice at once is imported once", async () => {
    const rows = sheet(["Clicked twice", "Kitchen", "10", "", "7", "", ""]);
    const replies = await Promise.all([run(rows), run(rows)]);
    assert.deepEqual(replies.map((r) => r.status), [200, 200]);
    assert.equal(await prisma.product.count({ where: { title: "Clicked twice" } }), 1);
    assert.equal((await find("Clicked twice")).variants[0].qty, 7);
  });
});

describe("a sheet of products already in the store", () => {
  it("changes what is filled in and leaves the rest", async () => {
    const item = await make.product({ price: 900, discountedPrice: 700, qty: 5, categoryId: shelf.id, description: "Keep me", gstRate: 18 });
    const rows = [["SKU", "Price", "Name"], [item.sku, "950", ""]];
    const plan = (await check(rows)).data.products[0];
    assert.deepEqual([plan.action, plan.id, plan.changes], ["update", item.product.id, ["price ₹900 → ₹950"]]);
    await run(rows);
    const now = await find(item.product.title);
    assert.deepEqual([now.description, now.gstRate, now.categoryId, now.variants.map((v) => [v.price, v.discountedPrice, v.qty])], ["Keep me", 18, shelf.id, [[950, 700, 5]]]);
    await run([["SKU", "Sale price", "Show in store"], [item.sku, "none", "no"]]);
    const after = await find(item.product.title);
    assert.deepEqual([after.variants[0].discountedPrice, after.isEnabled], [null, false]);
  });
  it("counts what was sold since the sheet was downloaded", async () => {
    const item = await make.product({ qty: 10 });
    await make.order({ lines: [[item, 4]] });
    await run([["SKU", "Stock", "Stock at download"], [item.sku, "15", "10"]]);
    assert.equal(await make.stockOf(item), 11);
    // Without that column: from the stock at the time of the check.
    const rows = [["SKU", "Stock"], [item.sku, "20"]];
    const { seen } = (await check(rows)).data.products[0];
    await make.order({ lines: [[item, 1]] });
    await run(rows, { seen });
    assert.equal(await make.stockOf(item), 19);
  });
  it("won't move a code to another product, or touch a deleted one", async () => {
    const [a, b, gone] = [await make.product(), await make.product(), await make.product({ deletedAt: new Date() })];
    const reply = await run([["Name", "SKU", "Price", "Category", "Stock"], [a.product.title, b.sku, "5", "", ""], [gone.product.title, "", "5", "Kitchen", "1"]]);
    assert.deepEqual(reply.data.products.map((p) => p.action), ["error", "error"]);
    assert.match(problems(reply).join(), /already belongs to .*A deleted product has this name/);
    assert.deepEqual((await check([["SKU", "Price"], ["TYPO-1", "5"]])).data.products.map((p) => p.action), ["error"], "never shown as a new product");
    assert.equal((await prisma.productVariant.findUnique({ where: { id: b.id } })).price, 1000);
  });
});

describe("sheets that can't be read", () => {
  it("are refused with a reason", async () => {
    const line = ["Pan", "Kitchen", "10", "", "1", "", ""];
    const cases = [undefined, "nonsense", {}, [], [["a", "b"], ["c", "d"]], [TITLES], [[...TITLES, "Price"], line], [TITLES, "x"], sheet(...Array(2001).fill(line))];
    for (const grid of cases) {
      for (const where of ["/check", ""]) {
        const reply = await send(where, grid);
        assert.equal(reply.status, 400, JSON.stringify(grid)?.slice(0, 60));
        assert.ok(reply.message);
      }
    }
    assert.equal((await check(sheet(line), { categories: "{bad" })).status, 400);
    assert.equal((await api.post(`${ADMIN}/import/check`, { as: staff })).status, 400);
  });
});

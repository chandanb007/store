const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");
const { form, photo, uploads } = require("../helpers/forms");

const ADMIN = "/api/admin/product";
let api, prisma, make, staff, category, red, blue;
before(async () => {
  ({ api, prisma, make } = await startStore());
  staff = await make.staff("products");
  category = await make.category();
  [red, blue] = [await photo("red"), await photo("blue")];
});
let count = 0;
const create = (files, values = {}) => {
  count += 1;
  return api.post(ADMIN, { as: staff, form: form({ title: `Pictured ${count}`, categoryId: category.id, variants: [{ price: 5, qty: 1 }], ...values }, files) });
};
const get = async (id) => (await api.get(`${ADMIN}/${id}`, { as: staff })).data;
const edit = async (id, values, files) => {
  const now = await get(id);
  return api.post(`${ADMIN}/${id}`, { as: staff, form: form({ title: now.title, categoryId: now.categoryId, variants: now.variants.map(({ id: v, price, qty }) => ({ id: v, price, qty })), ...values }, files) });
};
const names = (product) => product.productMedia.map((m) => m.media.altText);
const main = (product) => product.productMedia.filter((m) => m.isPrimary).map((m) => m.media.altText);

describe("product photos", () => {
  it("are saved with the product, the first as its main one", async () => {
    const before = uploads().length;
    const reply = await create([["primaryImages", "front.png", red], ["primaryImages", "back.png", blue], ["variantImages_0", "worn.png", red]]);
    assert.equal(reply.status, 201);
    const product = await get(reply.data.id);
    assert.deepEqual([names(product), main(product)], [["front.png", "back.png"], ["front.png"]]);
    assert.deepEqual(product.variants[0].productMedia.map((m) => m.media.altText), ["worn.png"]);
    assert.match(product.image, /^http:\/\/api\.test\/uploads\/products\/\d{4}\/\d\d\/[0-9a-f-]+\.png$/, "never the name it was sent with");
    assert.equal(uploads().length, before + 3);
  });
  it("can be added, chosen as main and removed", async () => {
    const { id } = (await create([["primaryImages", "one.png", red], ["primaryImages", "two.png", blue]])).data;
    const [one, two] = (await get(id)).productMedia;
    await edit(id, { primaryMediaId: two.id });
    assert.deepEqual(main(await get(id)), ["two.png"]);
    await edit(id, { primaryMediaId: "new:0" }, [["primaryImages", "three.png", red]]);
    assert.deepEqual([names(await get(id)), main(await get(id))], [["one.png", "two.png", "three.png"], ["three.png"]]);

    const before = uploads();
    const file = one.media.storageKey.split("/").pop();
    assert.ok(before.includes(file));
    assert.equal((await edit(id, { deletedProductMediaIds: [one.id] })).status, 200);
    assert.deepEqual(names(await get(id)), ["two.png", "three.png"]);
    assert.ok(!uploads().includes(file), "the file is deleted too");
    assert.equal(uploads().length, before.length - 1);
  });
  it("another one becomes main when the main one is removed", async () => {
    const { id } = (await create([["primaryImages", "one.png", red], ["primaryImages", "two.png", blue]])).data;
    await edit(id, { deletedProductMediaIds: [(await get(id)).productMedia[0].id] });
    assert.deepEqual(main(await get(id)), ["two.png"]);
  });
  it("of another product can't be removed", async () => {
    const [a, b] = [(await create([["primaryImages", "a.png", red]])).data.id, (await create([["primaryImages", "b.png", blue]])).data.id];
    await edit(a, { deletedProductMediaIds: [(await get(b)).productMedia[0].id] });
    assert.deepEqual(names(await get(b)), ["b.png"]);
  });
  it("leave no files behind when the save fails", async () => {
    const { id } = (await create([])).data;
    const before = uploads();
    assert.equal((await create([["primaryImages", "a.png", red]], { categoryId: 999999 })).status, 400);
    assert.equal((await edit(id, { categoryId: 999999 }, [["primaryImages", "a.png", red]])).status, 400);
    assert.equal((await edit(999999, {}, []).catch(() => ({ status: "no product" }))).status, "no product");
    assert.deepEqual(uploads(), before);
  });
  it("must be real photos, up to 5 MB", async () => {
    const before = [uploads(), await prisma.product.count()];
    const cases = [
      ["fake.png", Buffer.from("not a picture")],
      ["page.html", Buffer.from("<script>alert(1)</script>"), "text/html"],
      ["drawing.svg", Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), "image/svg+xml"],
      ["huge.png", Buffer.concat([red, Buffer.alloc(5 * 1024 * 1024)])],
    ];
    for (const file of cases) {
      const reply = await create([["primaryImages", "good.png", red], ["primaryImages", ...file]]);
      assert.equal(reply.status, 400, file[0]);
      assert.ok(reply.message);
    }
    // Files of a refused upload are removed in the background.
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.deepEqual([uploads(), await prisma.product.count()], before);
  });
  it("aren't saved for people who may not change products", async () => {
    const before = uploads();
    const values = [form({ title: "Mine" }, [["primaryImages", "a.png", red]])];
    assert.equal((await api.post(ADMIN, { as: await make.customer(), form: values[0] })).status, 403);
    assert.deepEqual(uploads(), before);
  });
});

describe("photos for several products at once", () => {
  const send = (files) => api.post(`${ADMIN}/import/photos`, { as: staff, form: form({}, files) });
  it("go to their products, and only once", async () => {
    const [a, b] = [await make.product(), await make.product()];
    const files = [[`photos_${a.product.id}`, "a1.png", red], [`photos_${a.product.id}`, "a2.png", blue], [`photos_${b.product.id}`, "b1.png", blue]];
    assert.equal((await send(files)).data.added, 3);
    assert.deepEqual([names(await get(a.product.id)), main(await get(a.product.id)), names(await get(b.product.id))], [["a1.png", "a2.png"], ["a1.png"], ["b1.png"]]);
    const before = uploads();
    assert.equal((await send(files)).data.added, 0);
    assert.deepEqual(uploads(), before);
  });
  it("are all refused when one doesn't belong anywhere", async () => {
    const { product } = await make.product();
    const before = uploads();
    assert.equal((await send([[`photos_${product.id}`, "a.png", red], ["photos_999999", "b.png", red]])).status, 404);
    assert.equal((await send([["photos_abc", "a.png", red]])).status, 400);
    assert.equal((await send([])).status, 400);
    assert.deepEqual([uploads(), names(await get(product.id))], [before, []]);
  });
});

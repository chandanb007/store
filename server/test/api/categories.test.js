const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");

const ADMIN = "/api/admin/category";
let api, prisma, make, staff;
before(async () => {
  ({ api, prisma, make } = await startStore());
  staff = await make.staff("products");
});
const form = (fields) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
};
const create = (fields) => api.post(ADMIN, { as: staff, form: form(fields) });
const row = (id) => prisma.category.findUnique({ where: { id } });
const shopNames = async (query = "") => (await api.get(`/api/category${query}`)).data.categories.map((c) => c.name);

describe("changing categories", () => {
  it("creates one from the form", async () => {
    const reply = await create({ name: "  Home & Living  ", description: " Lamps ", isEnabled: "true" });
    assert.equal(reply.status, 201);
    const saved = await row(reply.data.id);
    assert.deepEqual([saved.name, saved.slug, saved.description, saved.isEnabled], ["Home & Living", "home-living", "Lamps", true]);
    assert.equal((await row((await create({ name: "Hidden one", isEnabled: "false" })).data.id)).isEnabled, false);
    assert.equal((await create({ name: "रसोई का सामान" })).data.slug, "रसोई-का-सामान");
  });
  it("refuses bad or taken names", async () => {
    await make.category({ name: "Taken name", slug: "taken-name" });
    for (const name of ["", "ab", "x".repeat(201), "!!!!", "Taken name", "Taken-Name"]) {
      const reply = await create({ name });
      assert.equal(reply.status, 400, name);
      assert.ok(reply.message);
    }
  });
  it("saves changes, and its web address follows the name", async () => {
    const category = await make.category({ description: "Old" });
    const put = (body) => api.put(`${ADMIN}/${category.id}`, { as: staff, body });
    assert.equal((await put({ name: "Garden tools", description: "" })).status, 200);
    let saved = await row(category.id);
    assert.deepEqual([saved.name, saved.slug, saved.description, saved.isEnabled], ["Garden tools", "garden-tools", null, true]);
    assert.equal((await put({ name: "Garden tools", isEnabled: false })).status, 200);
    saved = await row(category.id);
    assert.deepEqual([saved.isEnabled, saved.slug], [false, "garden-tools"]);
  });
  it("refuses a change to a name in use", async () => {
    const [a, b] = [await make.category(), await make.category()];
    const reply = await api.put(`${ADMIN}/${a.id}`, { as: staff, body: { name: b.name } });
    assert.equal(reply.status, 400);
    assert.match(reply.message, /already used/);
    assert.equal((await row(a.id)).name, a.name);
  });
  it("shows and hides one", async () => {
    const category = await make.category();
    const set = (isEnabled) => api.post(`${ADMIN}/${category.id}/status`, { as: staff, body: { isEnabled } });
    assert.equal((await set(false)).status, 200);
    assert.equal((await row(category.id)).isEnabled, false);
    assert.equal((await set("true")).status, 400);
    assert.equal((await row(category.id)).isEnabled, false);
    assert.equal((await set(true)).status, 200);
    assert.equal((await row(category.id)).isEnabled, true);
  });
  it("says what is missing when no status is sent", async () => {
    const category = await make.category();
    assert.equal((await api.post(`${ADMIN}/${category.id}/status`, { as: staff, body: {} })).status, 400);
  });
  it("answers 404 for one that isn't there", async () => {
    const calls = [["get", ""], ["put", "", { name: "Something" }], ["delete", ""], ["get", "/products"], ["post", "/status", { isEnabled: true }], ["put", "/restore"]];
    for (const id of [999999, "abc", "99999999999"]) {
      for (const [method, end, body] of calls) {
        const { status } = await api[method](`${ADMIN}/${id}${end}`, { as: staff, body });
        assert.ok([400, 404].includes(status), `${method} ${id}${end}: ${status}`);
      }
    }
  });
});

describe("hidden and deleted categories", () => {
  it("take their products out of the store, and bring them back", async () => {
    const item = await make.product();
    const id = item.product.categoryId;
    const visible = async () => (await api.get(`/api/product/${item.product.slug}`)).status === 200;
    const { name } = await row(id);
    assert.ok((await shopNames()).includes(name));
    assert.ok(await visible());

    assert.equal((await api.delete(`${ADMIN}/${id}`, { as: staff })).status, 200);
    assert.ok(!(await shopNames()).includes(name));
    assert.ok(!(await visible()));
    assert.equal((await prisma.product.findUnique({ where: { id: item.product.id } })).categoryId, id, "products keep their category");

    assert.equal((await api.put(`${ADMIN}/${id}/restore`, { as: staff })).status, 200);
    assert.ok((await shopNames()).includes(name));
    assert.ok(await visible());

    await api.post(`${ADMIN}/${id}/status`, { as: staff, body: { isEnabled: false } });
    assert.ok(!(await shopNames()).includes(name));
    assert.ok(!(await visible()));
  });
});

describe("lists", () => {
  it("counts products the way each side sees them", async () => {
    const category = await make.category({ name: "Counted" });
    await make.product({ categoryId: category.id });
    await make.product({ categoryId: category.id, enabled: false });
    await make.product({ categoryId: category.id, deletedAt: new Date() });
    const shop = (await api.get("/api/category?search=Counted")).data.categories[0];
    const admin = (await api.get(`${ADMIN}/${category.id}`, { as: staff })).data;
    assert.deepEqual([shop.productCount, admin.productCount], [1, 2]);
    assert.equal(shop.status, undefined, "shoppers don't see the store's own fields");
  });
  it("lists a category's products", async () => {
    const item = await make.product();
    const { data } = await api.get(`${ADMIN}/${item.product.categoryId}/products`, { as: staff });
    assert.deepEqual(data.products, [{ id: item.product.id, title: item.product.title }]);
  });
  it("searches, filters and pages", async () => {
    for (const n of [1, 2, 3]) await make.category({ name: `Paged ${n}`, slug: `paged-${n}`, isEnabled: n !== 3 });
    const list = async (query) => (await api.get(`${ADMIN}?search=Paged&${query}`, { as: staff })).data;
    const first = await list("pageSize=2");
    assert.deepEqual(first.categories.map((c) => c.name), ["Paged 3", "Paged 2"]);
    assert.deepEqual(first.pagination, { page: 1, pageSize: 2, total: 3, totalPages: 2, hasNextPage: true, hasPreviousPage: false });
    assert.deepEqual((await list("pageSize=2&page=2")).categories.map((c) => c.name), ["Paged 1"]);
    assert.deepEqual((await list("status=active")).categories.map((c) => c.name), ["Paged 2", "Paged 1"]);
    assert.deepEqual((await list("status=inactive")).categories.map((c) => c.name), ["Paged 3"]);
    assert.deepEqual((await shopNames("?search=Paged&status=inactive")).sort(), ["Paged 1", "Paged 2"], "shoppers can't ask for hidden ones");
  });
  it("copes with odd addresses", async () => {
    for (const query of ["?page=abc&pageSize=-1", "?page=1e30", "?search=a&search=b", "?search[x]=1", "?pageSize=100000"]) {
      assert.equal((await api.get(`/api/category${query}`)).status, 200, query);
      assert.equal((await api.get(`${ADMIN}${query}`, { as: staff })).status, 200, `admin ${query}`);
    }
  });
});

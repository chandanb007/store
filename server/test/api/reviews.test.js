const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");

let api, prisma, make, staff;
before(async () => {
  ({ api, prisma, make } = await startStore());
  staff = await make.staff("reviews");
});
/** A customer who has received the product. */
const buyer = async (item, values) => {
  const shopper = await make.customer(values);
  await make.order({ shopper, lines: [[item, 1]], status: "DELIVERED" });
  return shopper;
};
const mine = (item) => `/api/reviews/product/${item.product.id}/mine`;
const write = (shopper, item, body) => api.put(mine(item), { as: shopper, body });
const shown = async (item, query = "") => (await api.get(`/api/reviews/product/${item.product.id}${query}`)).data;
/** Straight into the database, for lists. */
const saved = async (item, values = {}) => prisma.review.create({ data: { productId: item.product.id, userId: (await make.customer(values.user)).id, rating: values.rating ?? 5, comment: values.comment ?? null, isHidden: values.isHidden ?? false } });

describe("writing a review", () => {
  it("is for people who have received the product", async () => {
    const item = await make.product();
    const shopper = await make.customer();
    const can = async () => (await api.get(mine(item), { as: shopper })).data.canReview;
    assert.equal(await can(), false);
    await make.order({ shopper, lines: [[item, 1]], status: "SHIPPED" });
    assert.equal(await can(), false);
    assert.equal((await write(shopper, item, { rating: 5 })).status, 403);
    assert.equal(await prisma.review.count({ where: { productId: item.product.id } }), 0);
    await make.order({ shopper, lines: [[item, 1]], status: "DELIVERED" });
    assert.equal(await can(), true);
    assert.equal((await write(shopper, item, { rating: 5 })).status, 200);
  });
  it("shows it to everyone, without full names or emails", async () => {
    const item = await make.product();
    const shopper = await buyer(item, { firstName: "Asha", lastName: "Kulkarni" });
    await write(shopper, item, { rating: 4, comment: "  Lovely lamp  " });
    const data = await shown(item);
    assert.deepEqual([data.reviews[0].author, data.reviews[0].comment, data.reviews[0].rating], ["Asha K.", "Lovely lamp", 4]);
    assert.doesNotMatch(JSON.stringify(data), /Kulkarni|@example/);
    assert.deepEqual(data.summary, { rating: 4, reviewCount: 1, breakdown: { 5: 0, 4: 1, 3: 0, 2: 0, 1: 0 } });
  });
  it("replaces your earlier one, even with a double click", async () => {
    const item = await make.product();
    const shopper = await buyer(item);
    const replies = await Promise.all([write(shopper, item, { rating: 1 }), write(shopper, item, { rating: 1 })]);
    assert.deepEqual(replies.map((r) => r.status), [200, 200]);
    await write(shopper, item, { rating: 3, comment: "Changed my mind" });
    assert.deepEqual((await prisma.review.findMany({ where: { productId: item.product.id } })).map((r) => [r.rating, r.comment]), [[3, "Changed my mind"]]);
  });
  it("refuses ratings and comments that make no sense", async () => {
    const item = await make.product();
    const shopper = await buyer(item);
    for (const body of [{}, { rating: 0 }, { rating: 6 }, { rating: 4.5 }, { rating: "good" }, { rating: 5, comment: "x".repeat(1001) }, { rating: 5, isHidden: false }]) {
      assert.equal((await write(shopper, item, body)).status, 400, JSON.stringify(body).slice(0, 60));
    }
  });
  it("deletes only your own", async () => {
    const item = await make.product();
    const [asha, ravi] = [await buyer(item), await buyer(item)];
    await write(asha, item, { rating: 5 });
    await write(ravi, item, { rating: 1 });
    assert.equal((await api.delete(mine(item), { as: asha })).status, 200);
    assert.deepEqual((await prisma.review.findMany({ where: { productId: item.product.id } })).map((r) => r.userId), [ravi.id]);
  });
});

describe("hiding reviews", () => {
  const hide = (id, isHidden) => api.patch(`/api/admin/reviews/${id}`, { as: staff, body: { isHidden } });
  it("takes one out of the store and its rating", async () => {
    const item = await make.product();
    const shopper = await buyer(item);
    const { data: review } = await write(shopper, item, { rating: 1, comment: "Rude words" });
    await saved(item, { rating: 5 });
    assert.equal((await shown(item)).summary.rating, 3);
    assert.equal((await hide(review.id, true)).status, 200);
    const data = await shown(item);
    assert.deepEqual([data.summary.rating, data.summary.reviewCount, data.reviews.length], [5, 1, 1]);
    assert.equal((await api.get(`/api/product/${item.product.id}`)).data.rating, 5);

    // It can't be brought back by writing or deleting it.
    assert.equal((await write(shopper, item, { rating: 2, comment: "More rude words" })).status, 200);
    assert.equal((await shown(item)).reviews.length, 1);
    assert.equal((await api.delete(mine(item), { as: shopper })).status, 400);

    await hide(review.id, false);
    assert.equal((await shown(item)).reviews.length, 2);
  });
  it("refuses nonsense", async () => {
    assert.equal((await hide(999999, true)).status, 404);
    assert.equal((await hide("abc", true)).status, 404);
    const review = await saved(await make.product());
    assert.equal((await hide(review.id, "true")).status, 400);
  });
});

describe("lists of reviews", () => {
  it("pages a product's reviews, newest first", async () => {
    const item = await make.product();
    for (const rating of [1, 2, 3]) await saved(item, { rating });
    const first = await shown(item, "?pageSize=2");
    assert.deepEqual([first.reviews.map((r) => r.rating), first.pagination.hasNextPage, first.summary.rating], [[3, 2], true, 2]);
    const second = await shown(item, "?pageSize=2&page=2");
    assert.deepEqual([second.reviews.map((r) => r.rating), second.pagination.hasNextPage], [[1], false]);
  });
  it("the home page gets the 3 latest written ones, of products on sale", async () => {
    const item = await make.product();
    for (const n of [1, 2, 3, 4]) await saved(item, { comment: `Written ${n}` });
    await saved(item);
    await saved(item, { comment: "Hidden", isHidden: true });
    await saved(await make.product({ enabled: false }), { comment: "Not sold" });
    await saved(await make.product({ categoryId: (await make.category({ isEnabled: false })).id }), { comment: "Hidden category" });
    assert.deepEqual((await api.get("/api/reviews/recent")).data.map((r) => r.comment), ["Written 4", "Written 3", "Written 2"]);
  });
  it("staff can search and filter all of them", async () => {
    const item = await make.product({ title: "Findable vase", slug: "findable-vase" });
    await saved(item, { rating: 5, comment: "Great", user: { firstName: "Zubin" } });
    await saved(item, { rating: 1, comment: "Broken on arrival", isHidden: true });
    const list = async (query) => (await api.get(`/api/admin/reviews?${query}`, { as: staff })).data;
    const comments = async (query) => (await list(query)).reviews.map((r) => r.comment);
    assert.deepEqual(await comments("search=findable"), ["Broken on arrival", "Great"]);
    assert.deepEqual(await comments("search=findable&status=hidden"), ["Broken on arrival"]);
    assert.deepEqual(await comments("search=findable&status=visible"), ["Great"]);
    assert.deepEqual(await comments("search=findable&rating=5"), ["Great"]);
    assert.deepEqual(await comments("search=zubin"), ["Great"]);
    const paged = await list("search=findable&pageSize=1&page=2");
    assert.deepEqual([paged.reviews.length, paged.pagination.totalRecords, paged.pagination.totalPages], [1, 2, 2]);
    assert.ok(paged.summary.hidden >= 1);
  });
  it("answers sensibly for products that can't exist", async () => {
    const shopper = await make.customer();
    for (const id of ["abc", "0", "-1", "99999999999"]) {
      for (const [method, end] of [["get", ""], ["get", "/mine"], ["put", "/mine"], ["delete", "/mine"]]) {
        const { status } = await api[method](`/api/reviews/product/${id}${end}`, { as: shopper, body: method === "put" ? { rating: 5 } : undefined });
        assert.ok(status < 500, `${method} ${id}${end}: ${status}`);
      }
    }
    assert.ok((await api.patch("/api/admin/reviews/99999999999", { as: staff, body: { isHidden: true } })).status < 500);
  });
});

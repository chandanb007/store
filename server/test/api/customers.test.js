const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");

const ADMIN = "/api/admin/customers";
let api, prisma, make, owner, staff;
before(async () => {
  ({ api, prisma, make } = await startStore());
  owner = await make.owner();
  staff = await make.staff("customers");
});
const list = async (query, as = staff) => (await api.get(`${ADMIN}?${query}`, { as })).data;
const status = (id, isEnabled, as = staff) => api.patch(`${ADMIN}/${id}/status`, { as, body: { isEnabled } });

describe("the customer list", () => {
  it("adds up orders, leaving out cancelled ones", async () => {
    const shopper = await make.customer({ firstName: "Totals" });
    const kept = await make.order({ shopper });
    await make.order({ shopper, status: "CANCELLED" });
    const { customers } = await list("search=Totals");
    assert.deepEqual(customers.map((c) => [c.name, c.orders, c.spent]), [[`Totals ${shopper.lastName}`, 1, kept.grandTotal]]);
    assert.equal(new Date(customers[0].lastOrderAt).getTime(), kept.createdAt.getTime());
  });
  it("searches by every word, filters, sorts and pages", async () => {
    const make1 = (firstName, values) => make.customer({ firstName, lastName: "Listed", ...values });
    const [anu] = [await make1("Anu", { mobile: "9000000001" }), await make1("Bala", { isEnabled: false }), await make1("Chitra")];
    await make.order({ shopper: anu });
    const names = async (query) => (await list(`search=listed&${query}`)).customers.map((c) => c.firstName);
    assert.deepEqual(await names(""), ["Chitra", "Bala", "Anu"]);
    assert.deepEqual(await names("sort=name"), ["Anu", "Bala", "Chitra"]);
    assert.deepEqual((await names("sort=spent"))[0], "Anu");
    assert.deepEqual(await names("status=blocked"), ["Bala"]);
    assert.deepEqual(await names("orders=with"), ["Anu"]);
    assert.deepEqual(await names("orders=without"), ["Chitra", "Bala"]);
    assert.deepEqual(await names("sort=name&pageSize=2&page=2"), ["Chitra"]);
    assert.deepEqual((await list("search=9000000001")).customers.map((c) => c.firstName), ["Anu"]);
    assert.deepEqual((await list("search=listed%20bala")).customers.map((c) => c.firstName), ["Bala"]);
    const day = new Date().toISOString().slice(0, 10);
    assert.equal((await names(`from=${day}T00:00:00Z&to=${day}`)).length, 3, "the last day is included");
    assert.equal((await names("from=2100-01-01")).length, 0);
  });
  it("counts customers for the cards, not the team", async () => {
    const before = (await list("")).summary;
    const shopper = await make.customer({ isEnabled: false });
    await make.staff("orders");
    const after = (await list("search=nobody")).summary;
    assert.deepEqual([after.total - before.total, after.blocked - before.blocked, after.active - before.active], [1, 1, 0]);
    assert.ok(shopper);
  });
  it("shows the team to the owner only", async () => {
    assert.ok((await list("role=ALL&pageSize=100", owner)).customers.some((c) => c.role === "STAFF"));
    assert.deepEqual((await list("role=STAFF", owner)).customers.every((c) => c.role === "STAFF"), true);
    for (const query of ["role=ALL&pageSize=100", "role=ADMIN&pageSize=100"]) assert.ok((await list(query)).customers.every((c) => c.role === "CUSTOMER"), query);
    assert.equal((await api.get(`${ADMIN}?role=KING`, { as: owner })).status, 400);
    assert.equal((await api.get(`${ADMIN}?status=asleep`, { as: staff })).status, 400);
  });
  it("never sends passwords", async () => {
    const shopper = await make.customer({ firstName: "Secretive" });
    for (const url of ["?search=Secretive", `/${shopper.id}`, "/find?search=Secretive"]) {
      assert.doesNotMatch(JSON.stringify((await api.get(`${ADMIN}${url}`, { as: owner })).json), /password|\$2[aby]\$/, url);
    }
  });
});

describe("the short search", () => {
  it("finds customers only, from 2 letters, up to 8", async () => {
    for (let i = 0; i < 9; i += 1) await make.customer({ firstName: "Quick" });
    await make.staff("orders").then((s) => prisma.user.update({ where: { id: s.id }, data: { firstName: "Quick" } }));
    const as = await make.staff("coupons");
    const find = async (search) => (await api.get(`${ADMIN}/find?search=${search}`, { as })).data;
    const found = await find("quick");
    assert.equal(found.length, 8);
    assert.deepEqual(Object.keys(found[0]).sort(), ["email", "id", "name"]);
    assert.deepEqual([await find("q"), await find(""), await find("zzzz")], [[], [], []]);
  });
});

describe("one customer", () => {
  it("shows orders, addresses, cart, wishlist, coupons and history", async () => {
    const shopper = await make.customer({ firstName: "Meera" });
    const coupon = await make.coupon();
    const [lamp, vase] = [await make.product({ price: 2000 }), await make.product({ price: 300, discountedPrice: 200 })];
    const order = await make.order({ shopper, lines: [[lamp, 2]], couponCode: coupon.code });
    const cancelled = await make.order({ shopper, status: "CANCELLED" });
    await make.fillCart(shopper, [[vase, 3]]);
    await api.post("/api/wishlist", { as: shopper, body: { variantIds: [lamp.id] } });
    const { data } = await api.get(`${ADMIN}/${shopper.id}`, { as: staff });
    assert.deepEqual(data.orders.map((o) => o.orderNumber).sort(), [order.orderNumber, cancelled.orderNumber].sort());
    assert.deepEqual([data.stats.orders, data.stats.allOrders, data.stats.spent, data.stats.averageOrder], [1, 2, order.grandTotal, order.grandTotal]);
    assert.deepEqual([data.stats.cartItems, data.stats.cartValue, data.stats.wishlistItems], [3, 600, 1]);
    assert.deepEqual([data.cart.items[0].variant.sku, data.wishlist[0].variant.sku, data.coupons.used[0].code], [vase.sku, lamp.sku, coupon.code]);
    assert.equal(data.addresses.length, 2);
    const types = data.activity.map((a) => a.type);
    for (const type of ["ACCOUNT", "ADDRESS", "ORDER", "CANCEL", "COUPON", "WISHLIST"]) assert.ok(types.includes(type), type);
    const times = data.activity.map((a) => new Date(a.at).getTime());
    assert.deepEqual(times, [...times].sort((a, b) => b - a), "newest first");
  });
  it("the last order is the same here and in the list", async () => {
    const shopper = await make.customer({ firstName: "Lastly" });
    await make.order({ shopper });
    await make.order({ shopper, status: "CANCELLED" });
    const { data } = await api.get(`${ADMIN}/${shopper.id}`, { as: staff });
    assert.equal(data.stats.lastOrderAt, (await list("search=Lastly")).customers[0].lastOrderAt);
  });
  it("team accounts open for the owner only", async () => {
    const other = await make.staff("orders");
    assert.equal((await api.get(`${ADMIN}/${other.id}`, { as: staff })).status, 404);
    assert.equal((await api.get(`${ADMIN}/${other.id}`, { as: owner })).status, 200);
  });
  it("answers 404 for one that isn't there", async () => {
    for (const id of ["999999", "abc", "1.5", "99999999999", "99999999999999999999"]) {
      assert.equal((await api.get(`${ADMIN}/${id}`, { as: staff })).status, 404, id);
      assert.equal((await status(id, false)).status, 404, `block ${id}`);
    }
  });
});

describe("blocking a customer", () => {
  it("signs them out at once and stops them signing in, until unblocked", async () => {
    const shopper = await make.customer();
    const signIn = async () => (await api.post("/api/auth", { body: { email: shopper.email, password: make.PASSWORD } })).status;
    const usesCart = async () => (await api.get("/api/cart", { as: shopper })).status;
    assert.equal(await usesCart(), 200);
    assert.equal((await status(shopper.id, false)).status, 200);
    assert.ok([401, 403].includes(await usesCart()));
    assert.ok([400, 401, 403].includes(await signIn()));
    assert.equal((await status(shopper.id, true)).status, 200);
    assert.equal(await signIn(), 200);
  });
  it("isn't possible for yourself, or for the team unless you own the store", async () => {
    const other = await make.staff("orders");
    const on = async (user) => (await prisma.user.findUnique({ where: { id: user.id } })).isEnabled;
    assert.equal((await status(owner.id, false, owner)).status, 400);
    for (const user of [owner, other]) assert.equal((await status(user.id, false)).status, 404);
    assert.deepEqual([await on(owner), await on(other)], [true, true]);
    assert.equal((await status(other.id, false, owner)).status, 200);
    assert.equal(await on(other), false);
  });
  it("needs a clear yes or no", async () => {
    const shopper = await make.customer();
    for (const value of [undefined, "false", 0, null]) assert.equal((await status(shopper.id, value)).status, 400, String(value));
  });
});

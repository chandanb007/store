const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");
const { readMail } = require("../helpers/outbox");

const ADMIN = "/api/admin/staff";
let api, prisma, make, owner;
before(async () => {
  ({ api, prisma, make } = await startStore({ emails: true }));
  owner = await make.owner();
});
let count = 0;
const person = (values = {}) => { count += 1; return { firstName: "Ravi", lastName: "Shah", email: `helper${count}@example.com`, areas: ["orders"], ...values }; };
const add = (values) => api.post(ADMIN, { as: owner, body: person(values) });
const row = (id) => prisma.user.findUnique({ where: { id } });
const tokenOf = (link) => new URL(link).searchParams.get("token") ?? new URLSearchParams(new URL(link).hash.slice(1)).get("token");
const choose = (link, password = "A-new-password-9") => api.post("/api/auth/reset-password", { body: { token: tokenOf(link), password } });
const signIn = (email, password = "A-new-password-9") => api.post("/api/auth", { body: { email, password } });

describe("adding staff", () => {
  it("invites them to choose a password, then they can work in their areas only", async () => {
    const reply = await add({ areas: ["products", "orders"], email: "  New.Helper@Example.com " });
    assert.equal(reply.status, 201);
    const { member, invite } = reply.data;
    assert.deepEqual([member.email, member.role, member.areas, member.pending, member.isEnabled], ["new.helper@example.com", "STAFF", ["orders", "products"], true, true]);
    assert.match(reply.headers.get("cache-control"), /no-store/);
    assert.match((await readMail("staffInvite", member.email)).html, /Products and categories/);

    assert.equal((await signIn(member.email, "")).status, 400);
    assert.equal((await choose(invite.link)).status, 200);
    const session = await signIn(member.email);
    assert.equal(session.status, 200);
    const as = { token: session.data.token };
    assert.equal((await api.get("/api/admin/orders", { as })).status, 200);
    assert.equal((await api.get("/api/admin/customers", { as })).status, 403);
    assert.equal((await api.get(ADMIN, { as })).status, 403);
    assert.equal((await choose(invite.link, "Another-password-9")).status, 400, "the invitation works once");
    const listed = (await api.get(ADMIN, { as: owner })).data.team.find((m) => m.id === member.id);
    assert.equal(listed.pending, false);
  });
  it("refuses details that make no sense", async () => {
    for (const values of [{ firstName: "" }, { email: "nobody" }, { areas: [] }, { areas: ["staff"] }, { areas: ["orders", "orders"] }, { areas: "orders" }, { role: "ADMIN" }, { password: "x" }]) {
      assert.equal((await add(values)).status, 400, JSON.stringify(values));
    }
  });
  it("adds them once on a double click", async () => {
    const values = person();
    const replies = await Promise.all([1, 2].map(() => api.post(ADMIN, { as: owner, body: values })));
    assert.deepEqual(replies.map((r) => r.status).sort(), [201, 400]);
    assert.equal(await prisma.user.count({ where: { email: values.email } }), 1);
  });
  it("turns a customer into staff only when you confirm, and their old password stops working", async () => {
    const shopper = await make.customer();
    const order = await make.order({ shopper });
    const ask = await add({ email: shopper.email });
    assert.equal(ask.status, 409);
    assert.equal((await row(shopper.id)).role, "CUSTOMER");
    const { data } = await add({ email: shopper.email, convert: true });
    assert.equal(data.member.id, shopper.id);
    assert.notEqual((await signIn(shopper.email, make.PASSWORD)).status, 200);
    assert.equal((await api.get("/api/cart", { as: shopper })).status, 401, "signed out everywhere");
    assert.equal((await choose(data.invite.link)).status, 200);
    assert.equal((await make.loadOrder({ id: order.id })).userId, shopper.id);
  });
  it("won't touch owners, people already on staff or blocked customers", async () => {
    const people = [await make.owner(), await make.staff("orders"), await make.customer({ isEnabled: false })];
    for (const { id, email } of people) {
      const before = await row(id);
      assert.equal((await add({ email, convert: true })).status, 400);
      assert.deepEqual(await row(id), before);
    }
  });
});

describe("changing staff", () => {
  it("applies new areas at once", async () => {
    const helper = await make.staff("orders");
    const open = async (page) => (await api.get(`/api/admin/${page}`, { as: helper })).status;
    assert.deepEqual([await open("orders"), await open("reviews")], [200, 403]);
    const reply = await api.put(`${ADMIN}/${helper.id}`, { as: owner, body: { firstName: "Tara", lastName: "", areas: ["reviews"] } });
    assert.deepEqual([reply.status, reply.data.name, reply.data.areas], [200, "Tara", ["reviews"]]);
    assert.deepEqual([await open("orders"), await open("reviews")], [403, 200]);
  });
  it("switches an account off and on", async () => {
    const helper = await make.staff("orders");
    const set = (isEnabled) => api.patch(`${ADMIN}/${helper.id}/status`, { as: owner, body: { isEnabled } });
    const works = async () => (await api.get("/api/admin/orders", { as: helper })).status === 200;
    assert.equal((await set(false)).data.isEnabled, false);
    assert.equal(await works(), false);
    assert.notEqual((await signIn(helper.email, make.PASSWORD)).status, 200);
    await set(true);
    assert.equal((await signIn(helper.email, make.PASSWORD)).status, 200);
    assert.equal((await set("true")).status, 400);
  });
  it("takes the access away but keeps the account", async () => {
    const helper = await make.staff("orders", "customers");
    assert.equal((await api.delete(`${ADMIN}/${helper.id}`, { as: owner })).status, 200);
    assert.equal((await api.get("/api/admin/orders", { as: helper })).status, 403);
    assert.deepEqual([(await row(helper.id)).role, (await row(helper.id)).permissions], ["CUSTOMER", ""]);
    assert.equal((await api.delete(`${ADMIN}/${helper.id}`, { as: owner })).status, 404);
  });
  it("sends a new invitation only to someone who still needs it", async () => {
    const { member } = (await add()).data;
    const invite = (id) => api.post(`${ADMIN}/${id}/invite`, { as: owner });
    const again = await invite(member.id);
    assert.equal(again.status, 200);
    await api.patch(`${ADMIN}/${member.id}/status`, { as: owner, body: { isEnabled: false } });
    assert.equal((await invite(member.id)).status, 400);
    await api.patch(`${ADMIN}/${member.id}/status`, { as: owner, body: { isEnabled: true } });
    assert.equal((await choose(again.data.link)).status, 200);
    assert.equal((await invite(member.id)).status, 400);
  });
  it("can't be used on owners or customers", async () => {
    for (const user of [owner, await make.owner(), await make.customer()]) {
      const before = await row(user.id);
      const url = `${ADMIN}/${user.id}`;
      const replies = [
        await api.put(url, { as: owner, body: { firstName: "X", areas: ["orders"] } }), await api.patch(`${url}/status`, { as: owner, body: { isEnabled: false } }),
        await api.post(`${url}/invite`, { as: owner }), await api.delete(url, { as: owner }),
      ];
      assert.deepEqual(replies.map((r) => r.status), [404, 404, 404, 404]);
      assert.deepEqual(await row(user.id), before);
    }
  });
  it("lists the team without customers or passwords", async () => {
    const shopper = await make.customer();
    const { json, data } = await api.get(ADMIN, { as: owner });
    assert.ok(data.team.every((m) => ["ADMIN", "STAFF"].includes(m.role)) && !data.team.some((m) => m.id === shopper.id));
    assert.ok(data.areas.length >= 8);
    assert.doesNotMatch(JSON.stringify(json), /"password"|\$2[aby]\$/);
  });
});

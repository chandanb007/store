const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");

const ADMIN = "/api/admin/policies";
let api, owner;
before(async () => {
  let make;
  ({ api, make } = await startStore());
  owner = await make.owner();
});
const ANSWERS = {
  businessName: "Asha Traders", address: "12 Lake Road\nPune 411001", email: "help@asha.test", phone: "98765 43210", hours: "10 to 6", gstin: "",
  grievanceOfficer: "Asha Rao", courtCity: "Pune", deliveryMin: 3, deliveryMax: 7, returnDays: 10, returnPaidBy: "customer", damageDays: 2, refundDays: 5,
};
const details = (values) => api.put(`${ADMIN}/details`, { as: owner, body: { ...ANSWERS, ...values } });
const publish = (keys) => api.post(`${ADMIN}/publish`, { as: owner, body: { keys } });
const wording = (key, text) => api.put(`${ADMIN}/${key}`, { as: owner, body: { text } });
const page = (key) => api.get(`/api/policies/${key}`);
const draft = async (key) => (await api.get(ADMIN, { as: owner })).data.pages.find((p) => p.key === key);

// In order: each step builds on the one before.
describe("policy pages", { concurrency: false }, () => {
  it("show shoppers nothing at first, and can't be published without details", async () => {
    assert.deepEqual((await api.get("/api/policies")).data, { pages: [], deliveryTime: null });
    assert.equal((await page("refunds")).status, 404);
    assert.equal((await publish(["refunds"])).status, 400);
  });
  it("refuse details that are missing or make no sense", async () => {
    const cases = [
      { businessName: "" }, { email: "x" }, { phone: "12" }, { gstin: "123" }, { deliveryMin: 0 }, { deliveryMin: 8 }, { returnDays: -1 }, { returnDays: 1.5 }, { returnPaidBy: "nobody" },
      { grievanceOfficer: undefined }, { address: "x".repeat(401) }, { businessName: "Two\nlines" },
    ];
    for (const values of cases) {
      const reply = await details(values);
      assert.equal(reply.status, 400, JSON.stringify(values).slice(0, 60));
      assert.doesNotMatch(reply.message, /"|undefined/);
    }
    assert.equal((await draft("contact")).text, null);
  });
  it("are written from the details", async () => {
    assert.equal((await details()).status, 200);
    assert.match((await draft("contact")).text, /Asha Traders[\s\S]*help@asha\.test|help@asha\.test[\s\S]*Asha Traders/);
    assert.match((await draft("shipping")).text, /₹100 per order[\s\S]*3–7 working days/);
    assert.match((await draft("refunds")).text, /within 10 days of delivery[\s\S]*You pay for sending it back[\s\S]*within 5 days/);
    assert.match((await draft("terms")).text, /courts in Pune/);
    await details({ returnDays: 0 });
    assert.match((await draft("refunds")).text, /don't take back items because you changed your mind/);
    await details();
    for (const key of ["contact", "shipping", "refunds", "privacy", "terms"]) assert.doesNotMatch((await draft(key)).text, /undefined|null|NaN|\[object/, key);
  });
  it("reach shoppers only when published", async () => {
    assert.equal((await page("shipping")).status, 404);
    assert.equal((await publish(["shipping", "refunds"])).status, 200);
    const list = (await api.get("/api/policies")).data;
    assert.deepEqual([list.pages.map((p) => p.key), list.deliveryTime], [["shipping", "refunds"], "3–7 working days"]);
    const before = (await page("shipping")).data;

    await details({ deliveryMax: 9 });
    assert.equal((await draft("shipping")).changed, true);
    assert.deepEqual((await page("shipping")).data, before, "a change waits for publishing");
    await publish(["shipping", "refunds"]);
    assert.match((await page("shipping")).data.text, /3–9 working days/);
    assert.equal((await draft("shipping")).changed, false);
  });
  it("keep their date when nothing changed", async () => {
    const { updatedAt } = (await page("refunds")).data;
    await publish(["refunds"]);
    assert.equal((await page("refunds")).data.updatedAt, updatedAt);
  });
  it("can have the owner's own wording, and go back", async () => {
    assert.equal((await wording("shipping", "  We ship\r\non Mondays <b>only</b>.  ")).status, 200);
    assert.equal((await draft("shipping")).custom, true);
    await publish(["shipping"]);
    assert.equal((await page("shipping")).data.text, "We ship\non Mondays <b>only</b>.");
    assert.equal((await wording("shipping", null)).status, 200);
    assert.match((await draft("shipping")).text, /3–9 working days/);
    for (const text of ["", "   ", 5, undefined, "x".repeat(20001)]) assert.equal((await wording("shipping", text)).status, 400, String(text).slice(0, 10));
  });
  it("can be taken down", async () => {
    assert.equal((await api.delete(`${ADMIN}/shipping/published`, { as: owner })).status, 200);
    assert.equal((await page("shipping")).status, 404);
    assert.deepEqual((await api.get("/api/policies")).data.pages.map((p) => p.key), ["refunds"]);
  });
  it("only exist under their own names", async () => {
    for (const key of ["nothing", "constructor", "__proto__"]) {
      assert.equal((await page(key)).status, 404, key);
      assert.equal((await wording(key, "Hello")).status, 404, key);
      assert.equal((await api.delete(`${ADMIN}/${key}/published`, { as: owner })).status, 404, key);
      assert.equal((await publish([key])).status, 400, key);
    }
    for (const keys of [undefined, [], "terms"]) assert.equal((await publish(keys)).status, 400);
  });
  it("saved at the same moment don't undo each other", async () => {
    const replies = await Promise.all([wording("terms", "My terms"), wording("privacy", "My privacy"), wording("contact", "My contact")]);
    assert.deepEqual(replies.map((r) => r.status), [200, 200, 200]);
    assert.deepEqual([(await draft("terms")).text, (await draft("privacy")).text, (await draft("contact")).text], ["My terms", "My privacy", "My contact"]);
  });
  it("can be changed while people are reading them", async () => {
    let done = false;
    const visitors = [1, 2, 3, 4].map(async () => { while (!done) await page("refunds"); });
    const statuses = [];
    for (let i = 0; i < 20; i += 1) statuses.push((await wording("terms", `Terms ${i}`)).status);
    done = true;
    await Promise.all(visitors);
    assert.deepEqual([...new Set(statuses)], [200]);
  });
  it("warn when the banner promises free delivery", async () => {
    const banner = (announcement) => api.put("/api/settings/theme", { as: owner, body: { announcement } });
    await banner("Free shipping today!");
    assert.match((await api.get(ADMIN, { as: owner })).data.warning, /Free shipping today!/);
    await banner("Handmade in India");
    assert.equal((await api.get(ADMIN, { as: owner })).data.warning, null);
  });
});

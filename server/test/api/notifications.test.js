const { describe, it, before, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const { startStore, until } = require("../helpers/app");
const { startMailServer, PASSWORD } = require("../helpers/providers");
const { mails, readMail } = require("../helpers/outbox");

const ADMIN = "/api/admin/notifications";
let api, make, mail, owner;
before(async () => {
  mail = await startMailServer();
  // Emails are off at first. The password reset can't be, even if the file says so.
  ({ api, make } = await startStore({ settings: { "notifications.json": { emailEnabled: false, templates: { passwordReset: { enabled: false } } } } }));
});
// A new owner each time: test messages are limited to 10 a minute for each.
beforeEach(async () => { owner = await make.owner(); mail.mode = "ok"; mail.messages.length = 0; });

const put = (path, body) => api.put(`${ADMIN}/${path}`, { as: owner, body });
const post = (path, body = {}) => api.post(`${ADMIN}/${path}`, { as: owner, body });
const overview = async () => (await api.get(ADMIN, { as: owner })).data;
const template = async (key) => (await overview()).templates.find((t) => t.key === key);
const channel = (email) => put("channels", { email });
const outbox = () => put("provider", { mode: "outbox" });
const WORDS = { enabled: true, subject: "Paid: {{orderNumber}}", heading: "Thanks {{firstName}}", message: "We got {{ total }}.", button: "Look" };
const logged = async (kind, to) => (await overview()).activity.find((a) => a.kind === kind && (!to || a.to === to));
/** An order made while emails are off (its invoice is slow to make), then moved on with them on. */
const moveOrder = async (values, status) => {
  await channel(false);
  const shopper = await make.customer(values);
  const order = await make.order({ shopper });
  await channel(true);
  assert.equal((await api.patch(`/api/admin/orders/${order.id}`, { as: await make.staff("orders"), body: { status } })).status, 200);
  return { ...order, shopper };
};

describe("email wording", () => {
  it("is used in the emails customers get", async () => {
    assert.equal((await put("templates/PAID", WORDS)).status, 200);
    const order = await moveOrder({ firstName: "Mira <b>" }, "PAID");
    const { html, eml } = await readMail("PAID", order.shopper.email);
    assert.match(html, /Thanks Mira &lt;b&gt;/);
    assert.match(html, /We got ₹1,100\./);
    assert.match(eml, new RegExp(`Subject: Paid: ${order.orderNumber}`));
    assert.doesNotMatch(html, /\{\{|<b>/);
  });
  it("can go back to the original", async () => {
    const { defaults } = await template("PROCESSING");
    await put("templates/PROCESSING", WORDS);
    assert.equal((await template("PROCESSING")).customized, true);
    const { data } = await post("templates/PROCESSING/reset");
    assert.deepEqual([data.subject, data.message, data.customized, data.enabled], [defaults.subject, defaults.message, false, true]);
    await put("templates/PROCESSING", { ...WORDS, enabled: false });
    assert.equal((await post("templates/PROCESSING/reset")).data.enabled, false, "an email that's off stays off");
    await put("templates/PROCESSING", WORDS);
  });
  it("refuses gaps, unknown names and unknown emails", async () => {
    for (const change of [{ subject: "" }, { heading: " " }, { message: "x".repeat(3001) }, { button: undefined }, { enabled: undefined }, { message: "Hi {{password}}" }, { subject: "{{returnNumber}}" }]) {
      assert.equal((await put("templates/PAID", { ...WORDS, ...change })).status, 400, JSON.stringify(change).slice(0, 50));
    }
    for (const key of ["nothing", "constructor", "__proto__"]) {
      const replies = [await put(`templates/${key}`, WORDS), await post(`templates/${key}/reset`), await post(`templates/${key}/preview`), await post(`templates/${key}/test`, { to: "me@example.com" })];
      assert.deepEqual(replies.map((r) => r.status), [404, 404, 404, 404], key);
    }
  });
  it("keeps every change when two are saved together", async () => {
    await Promise.all(["SHIPPED", "DELIVERED", "welcome"].map((key) => put(`templates/${key}`, { ...WORDS, subject: key, message: "Hello" })));
    for (const key of ["SHIPPED", "DELIVERED", "welcome"]) assert.equal((await template(key)).subject, key);
  });
});

describe("previews and test emails", () => {
  it("every email can be previewed, without gaps", async () => {
    const { templates } = await overview();
    assert.ok(templates.length >= 14);
    for (const { key } of templates) {
      const { status, data } = await post(`templates/${key}/preview`);
      assert.equal(status, 200, key);
      assert.ok(data.subject && data.html.includes("</html>"), key);
      assert.doesNotMatch(data.subject + data.html, /undefined|NaN|\[object|\{\{/, key);
    }
  });
  it("shows wording that isn't saved, and keeps it harmless", async () => {
    const before = await template("PAID");
    const { data } = await post("templates/PAID/preview", { template: { ...WORDS, message: "<script>alert(1)</script>" } });
    assert.match(data.html, /&lt;script&gt;/);
    assert.doesNotMatch(data.html, /<script/);
    assert.deepEqual(await template("PAID"), before);
    assert.equal((await post("templates/PAID/preview", { template: { ...WORDS, message: "{{nope}}" } })).status, 400);
  });
  it("sends a test to one address only", async () => {
    await outbox();
    const { status, data } = await post("templates/PAID/test", { to: "me@example.com" });
    assert.deepEqual([status, data.status], [200, "saved"]);
    assert.match((await readMail("test-PAID", "me@example.com")).eml, /\[Test\]/);
    for (const to of [undefined, "", "me", "a@b.com, c@d.com", ["a@b.com"], { a: 1 }]) assert.equal((await post("templates/PAID/test", { to })).status, 400, JSON.stringify(to));
  });
  it("limits tests to 10 a minute", async () => {
    await outbox();
    const statuses = [];
    for (let i = 0; i < 11; i += 1) statuses.push((await post("templates/PAID/test", { to: "me@example.com" })).status);
    assert.deepEqual([statuses[9], statuses[10]], [200, 429]);
  });
});

describe("switching emails off", () => {
  it("stops one kind", async () => {
    await put("templates/PAID", { ...WORDS, enabled: false });
    const { shopper } = await moveOrder({}, "PAID");
    assert.equal((await until(() => logged("PAID", shopper.email), "the note that it was skipped")).status, "skipped");
    assert.equal(mails("PAID", shopper.email).length, 0);
    await put("templates/PAID", WORDS);
  });
  it("stops all, except password resets", async () => {
    await channel(false);
    const shopper = await make.customer();
    const order = await make.order({ shopper });
    await api.patch(`/api/admin/orders/${order.id}`, { as: await make.staff("orders"), body: { status: "SHIPPED" } });
    await api.post("/api/auth/forgot-password", { body: { email: shopper.email } });
    await readMail("passwordReset", shopper.email);
    assert.deepEqual([mails("orderPlaced", shopper.email), mails("SHIPPED", shopper.email)], [[], []]);
  });
  it("can't stop password resets", async () => {
    assert.equal((await template("passwordReset")).enabled, true);
    const words = { enabled: false, subject: "Reset", heading: "Reset", message: "Here", button: "Go" };
    assert.equal((await put("templates/passwordReset", words)).status, 400);
    assert.equal((await template("passwordReset")).enabled, true);
  });
  it("needs a clear answer", async () => {
    for (const body of [{}, { email: "no" }, { email: 0 }, { fax: true }]) assert.equal((await put("channels", body)).status, 400, JSON.stringify(body));
  });
});

describe("the mail provider", () => {
  const save = (values) => put("provider", mail.settings(values));
  it("keeps the password secret, and keeps it when left out", async () => {
    const saved = await save();
    assert.deepEqual([saved.status, saved.data.hasPassword], [200, true]);
    const again = await save({ pass: undefined, fromName: "New name" });
    assert.deepEqual([again.data.hasPassword, again.data.fromName], [true, "New name"]);
    assert.equal((await post("provider/test")).status, 200, "the kept password still works");
    assert.ok(!JSON.stringify([saved.json, await overview()]).includes(PASSWORD));
    assert.ok(!fs.readFileSync(process.env.NOTIFICATION_SETTINGS_FILE, "utf8").includes(PASSWORD));
    assert.equal((await save({ pass: "" })).data.hasPassword, false);
  });
  it("refuses settings that can't work", async () => {
    for (const change of [{ mode: "pigeon" }, { host: "" }, { host: "http://mail" }, { port: 0 }, { port: 70000 }, { fromEmail: "" }, { fromEmail: "x" }, { replyTo: "x" }, { redirectTo: "x" }]) {
      assert.equal((await save(change)).status, 400, JSON.stringify(change));
    }
  });
  it("can be checked before saving", async () => {
    await outbox();
    assert.equal((await post("provider/test", mail.settings())).status, 200);
    const wrong = await post("provider/test", mail.settings({ pass: "wrong" }));
    assert.deepEqual([wrong.status, /connect/i.test(wrong.message)], [422, true]);
    assert.equal((await post("provider/test", mail.settings({ host: "" }))).status, 400);
    assert.equal((await overview()).provider.mode, "outbox");
  });
  it("sends real emails, but never to made-up addresses", async () => {
    await save();
    assert.equal((await post("templates/PAID/test", { to: "asha@home.internal" })).data.status, "sent");
    assert.deepEqual(mail.messages.map((m) => m.to), ["asha@home.internal"]);
    assert.match(mail.messages[0].text, /From: "?Test Store"? <shop@store\.internal>/);
    for (const to of ["demo@example.com", "demo@shop.test"]) assert.equal((await post("templates/PAID/test", { to })).data.status, "saved");
    assert.equal(mail.messages.length, 1);
  });
  it("sends everything to the test inbox when there is one", async () => {
    await save({ redirectTo: "me@office.internal" });
    await post("templates/PAID/test", { to: "asha@home.internal" });
    assert.deepEqual(mail.messages.map((m) => m.to), ["me@office.internal"]);
    assert.match(mail.messages[0].text, /for asha@home\.internal/);
  });
  it("says why a test failed", async () => {
    await save();
    mail.mode = "refuse";
    const reply = await post("templates/PAID/test", { to: "asha@home.internal" });
    assert.deepEqual([reply.status, /No such mailbox/.test(reply.message)], [422, true]);
    assert.equal((await logged("test:PAID")).status, "failed");
  });
  it("never holds up an order when it's broken", async () => {
    await save();
    mail.mode = "refuse";
    const { shopper } = await moveOrder({ email: "ravi@home.internal" }, "PAID");
    const entry = await until(() => logged("PAID", shopper.email), "the failure in the list");
    assert.deepEqual([entry.status, /trying|retrying/.test(entry.detail)], ["retrying", true]);
    await outbox();
  });
});

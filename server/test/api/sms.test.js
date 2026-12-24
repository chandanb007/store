const { describe, it, before, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const { startStore, until } = require("../helpers/app");
const { startSmsCompany } = require("../helpers/providers");
const { readSms } = require("../helpers/outbox");

const ADMIN = "/api/admin/notifications";
const KEY = "test-sms-key-123";
// Returns need an address to send things to.
const SELLER = { name: "Test Store", address: "1 Market Road, Pune", state: "Maharashtra", email: "shop@example.com", phone: "9876543210", invoiceNote: "", signatory: "", gstRegistered: false, gstin: "", defaultRate: null };
let api, make, company, owner;
before(async () => {
  company = await startSmsCompany();
  ({ api, make } = await startStore({ settings: { "business.json": SELLER } }));
});
beforeEach(async () => { owner = await make.owner(); company.mode = "ok"; company.requests.length = 0; });

const put = (path, body) => api.put(`${ADMIN}/${path}`, { as: owner, body });
const post = (path, body = {}) => api.post(`${ADMIN}/${path}`, { as: owner, body });
const overview = async () => (await api.get(ADMIN, { as: owner })).data;
const channel = (sms) => put("channels", { sms });
const outbox = () => put("sms/provider", { name: "outbox" });
const FAST2SMS = { name: "fast2sms", secret: KEY, senderId: "MYSHOP", entityId: "1234567890" };
const TWILIO = { name: "twilio", secret: KEY, accountSid: `AC${"a".repeat(32)}`, from: "+14155550100" };
const test_ = (event = "SHIPPED", to = "98765 43210") => post(`sms/templates/${event}/test`, { to });
const logged = async (kind, status) => (await overview()).activity.find((a) => a.channel === "sms" && a.kind === kind && a.status === status);
let last = 0;
const phone = () => { last += 1; return `98000${String(last).padStart(5, "0")}`; };
const move = async (order, status) => api.patch(`/api/admin/orders/${order.id}`, { as: await make.staff("orders"), body: { status } });

describe("SMS to customers", () => {
  it("are off until you switch them on", async () => {
    assert.equal((await overview()).channels.sms, false);
    const [off, on] = [phone(), phone()];
    await make.order({ shopper: await make.customer({ mobile: off }) });
    await new Promise((resolve) => setTimeout(resolve, 300)); // it would be sent in the background
    assert.deepEqual((await channel(true)).data, { email: false, sms: true });
    await make.order({ shopper: await make.customer({ mobile: on }) });
    await readSms("orderPlaced", `91${on}`);
    assert.deepEqual((await overview()).activity.map((a) => a.to), [`+91${on}`]);
  });
  it("go to the customer's own number, or else the delivery one", async () => {
    const mobile = phone();
    const order = await make.order({ shopper: await make.customer({ firstName: "Asha", mobile }) });
    const text = await readSms("orderPlaced", `91${mobile}`);
    assert.match(text, new RegExp(`Hi Asha, your order ${order.orderNumber} for Rs\\.1,100 is confirmed`));
    const shopper = await make.customer({ mobile: null });
    const delivery = phone();
    await make.order({ shopper, address: await make.address(shopper, { mobile: delivery }) });
    await readSms("orderPlaced", `91${delivery}`);
  });
  it("can't carry a link in someone's name", async () => {
    const mobile = phone();
    await make.order({ shopper: await make.customer({ firstName: "Win at http://evil.example/x now", mobile }) });
    assert.doesNotMatch((await readSms("orderPlaced", `91${mobile}`)).split(", your order")[0], /[:/.]\S/);
  });
  it("follow the order's steps, in your words", async () => {
    const mobile = phone();
    assert.equal((await put("sms/templates/SHIPPED", { enabled: true, message: "On its way: {{orderNumber}} ({{itemCount}}) {{trackingLink}}" })).status, 200);
    const order = await make.order({ shopper: await make.customer({ mobile }) });
    await move(order, "SHIPPED");
    assert.match(await readSms("SHIPPED", `91${mobile}`), new RegExp(`On its way: ${order.orderNumber} \\(1\\) http://store\\.test/`));
  });
  it("leave out what you switched off", async () => {
    await put("sms/templates/PROCESSING", { enabled: false, message: "Packing" });
    const order = await make.order({ shopper: await make.customer({ mobile: phone() }) });
    await move(order, "PROCESSING");
    await until(() => logged("PROCESSING", "skipped"), "the note that it was skipped");
  });
  it("don't use letters that make every SMS cost more", async () => {
    // One letter outside the SMS alphabet (₹, for example) leaves room for 70 instead of 160.
    const { sample, templates } = (await overview()).sms;
    for (const [name, value] of Object.entries(sample)) assert.match(value, /^[\x20-\x7e]*$/, name);
    for (const t of templates) assert.match(t.defaults.message, /^[\x20-\x7e]*$/, t.key);
    const mobile = phone();
    const order = await make.order({ shopper: await make.customer({ mobile }), status: "DELIVERED" });
    const form = new FormData();
    form.set("data", JSON.stringify({ items: [{ orderItemId: order.items[0].id, qty: 1 }], reason: "CHANGED_MIND" }));
    const { data } = await api.post(`/api/returns/order/${order.id}`, { as: order.shopper, form });
    const as = await make.staff("orders");
    for (const [step, body] of [["approve", {}], ["receive", {}], ["refund", { amount: 900, method: "CASH" }]]) {
      const reply = await api.post(`/api/admin/returns/${data.id}/${step}`, { as, body });
      assert.equal(reply.status, 200, `${step}: ${reply.message}`);
    }
    assert.match(await readSms("RETURN_REFUNDED", `91${mobile}`), /We've refunded Rs\.900 for your return/);
  });
});

describe("SMS wording", () => {
  it("can go back to the original, keeping the switch and template ID", async () => {
    await put("sms/templates/DELIVERED", { enabled: false, message: "Here!", templateId: "T-1" });
    const { data } = await post("sms/templates/DELIVERED/reset");
    assert.deepEqual([data.enabled, data.templateId, data.customized, /has been delivered/.test(data.message)], [false, "T-1", false, true]);
  });
  it("refuses gaps, unknown names and unknown messages", async () => {
    const good = { enabled: true, message: "Hello" };
    for (const change of [{ message: "" }, { message: "x".repeat(481) }, { message: "{{password}}" }, { message: "{{refundAmount}}" }, { templateId: "a b" }, { enabled: undefined }]) assert.equal((await put("sms/templates/SHIPPED", { ...good, ...change })).status, 400, JSON.stringify(change).slice(0, 50));
    for (const key of ["nothing", "passwordReset", "constructor"]) assert.deepEqual([(await put(`sms/templates/${key}`, good)).status, (await post(`sms/templates/${key}/reset`)).status, (await test_(key)).status], [404, 404, 404], key);
  });
});

describe("the SMS provider", () => {
  it("keeps the key secret, and only for the company it's from", async () => {
    const saved = await put("sms/provider", FAST2SMS);
    assert.deepEqual([saved.status, saved.data.hasSecret], [200, true]);
    assert.equal((await put("sms/provider", { ...FAST2SMS, secret: undefined, senderId: "NEWSHP" })).data.hasSecret, true);
    assert.equal((await put("sms/provider", { ...TWILIO, secret: undefined })).status, 400, "another company needs its own key");
    assert.ok(!JSON.stringify([saved.json, await overview()]).includes(KEY));
    assert.ok(!fs.readFileSync(process.env.NOTIFICATION_SETTINGS_FILE, "utf8").includes(KEY));
    await outbox();
    assert.equal((await put("sms/provider", { ...FAST2SMS, secret: undefined })).status, 200, "still there after a pause");
    assert.equal((await post("sms/provider/test", { ...TWILIO, secret: "" })).status, 422);
    assert.equal(company.requests.length, 0);
  });
  it("refuses settings that can't work", async () => {
    for (const body of [{}, { name: "pigeon" }, { ...FAST2SMS, senderId: "" }, { ...FAST2SMS, senderId: "TOOLONGID" }, { ...FAST2SMS, entityId: "abc" }, { ...TWILIO, accountSid: "AC1" }, { ...TWILIO, from: "12" }, { ...FAST2SMS, redirectTo: "123" }]) assert.equal((await put("sms/provider", body)).status, 400, JSON.stringify(body));
  });
  it("gets each message the way it wants it", async () => {
    await put("sms/templates/SHIPPED", { enabled: true, message: "Sent {{orderNumber}}", templateId: "T9" });
    await put("sms/provider", FAST2SMS);
    assert.equal((await test_()).data.status, "sent");
    const [fast] = company.requests;
    assert.deepEqual([fast.path, fast.headers.authorization], ["/dev/bulkV2", KEY]);
    assert.deepEqual(fast.query, { route: "dlt_manual", sender_id: "MYSHOP", message: "Sent ORD00001234", numbers: "9876543210", template_id: "T9", entity_id: "1234567890" });

    await put("sms/provider", { name: "msg91", secret: KEY });
    assert.equal((await test_()).data.status, "sent");
    assert.deepEqual(JSON.parse(company.requests[1].body), { template_id: "T9", recipients: [{ mobiles: "919876543210", orderNumber: "ORD00001234" }] });
    assert.equal((await test_("PAID")).status, 422, "MSG91 needs a template ID");

    await put("sms/provider", TWILIO);
    assert.equal((await test_()).data.status, "sent");
    assert.deepEqual(Object.fromEntries(new URLSearchParams(company.requests[2].body)), { To: "+919876543210", Body: "Sent ORD00001234", From: "+14155550100" });
    assert.equal(company.requests.length, 3);
  });
  it("can be checked without sending", async () => {
    assert.match((await post("sms/provider/test", FAST2SMS)).data.detail, /Rs\.50/);
    assert.equal((await post("sms/provider/test", TWILIO)).status, 200);
    assert.ok(company.requests.every((r) => !/bulkV2|Messages/.test(r.path)));
    company.mode = "refuse";
    const reply = await post("sms/provider/test", FAST2SMS);
    assert.deepEqual([reply.status, /Not today/.test(reply.message)], [422, true]);
  });
  it("sends everything to the test phone when there is one", async () => {
    await put("sms/provider", { ...FAST2SMS, redirectTo: "90000 00001" });
    await test_();
    assert.equal(company.requests[0].query.numbers, "9000000001");
  });
  it("gives a clear answer when a test fails", async () => {
    await put("sms/provider", FAST2SMS);
    for (const to of ["", "12345", "hello", undefined, { a: 1 }]) assert.equal((await test_("SHIPPED", to ?? null)).status, 400, String(to));
    company.mode = "refuse";
    assert.match((await test_()).message, /Not today/);
    company.mode = "lost";
    assert.match((await test_()).message, /isn't known whether/);
    assert.equal(company.requests.length, 2);
  });
  it("tries again only when the SMS surely didn't go", async () => {
    await put("sms/provider", FAST2SMS);
    const shopper = () => make.customer({ email: `buyer${phone()}@home.internal`, mobile: phone() });
    company.mode = "busy";
    await make.order({ shopper: await shopper() });
    await until(() => logged("orderPlaced", "retrying"), "the retry in the list");
    company.mode = "lost";
    await make.order({ shopper: await shopper() });
    await until(() => logged("orderPlaced", "failed"), "the failure in the list");
  });
  it("never texts demo customers", async () => {
    await put("sms/provider", FAST2SMS);
    const mobile = phone();
    await make.order({ shopper: await make.customer({ mobile }) }); // @example.com
    await readSms("orderPlaced", `91${mobile}`);
    assert.equal(company.requests.length, 0);
  });
});

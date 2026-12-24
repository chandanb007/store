const { describe, it, before, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { startStore, until } = require("../helpers/app");
const { startMailServer, startSmsCompany } = require("../helpers/providers");
const { mails, readMail, readSms } = require("../helpers/outbox");

const ADMIN = "/api/admin/campaigns";
let api, prisma, make, mail, company, staff, owner, sender;
before(async () => {
  [mail, company] = [await startMailServer(), await startSmsCompany()];
  Object.assign(process.env, { BULK_EMAILS_PER_MINUTE: "6000", BULK_SMS_PER_MINUTE: "6000", BULK_SMS_HOURS: "0-24" });
  ({ api, prisma, make } = await startStore());
  owner = await make.owner();
  sender = require("../../src/services/campaigns/campaignSender");
});
// Each test has its own audience: the customers of the tests before it are blocked.
beforeEach(async () => {
  await prisma.user.updateMany({ where: { role: "CUSTOMER" }, data: { isEnabled: false } });
  staff = await make.staff("messages");
  mail.mode = company.mode = "ok";
  mail.messages.length = company.requests.length = mail.attempts = 0;
  company.hold = null;
  await settings("channels", { email: true, sms: true });
  await settings("provider", { mode: "outbox" });
  await settings("sms/provider", { name: "outbox" });
});
const settings = async (path, body) => assert.equal((await api.put(`/api/admin/notifications/${path}`, { as: owner, body })).status, 200);
const realMail = (values) => settings("provider", mail.settings(values));
const realSms = (values) => settings("sms/provider", { name: "fast2sms", secret: "test-key", senderId: "MYSHOP", ...values });

let count = 0;
/** A customer whose messages would really be sent (@example.com ones are only saved). */
const person = (values) => { count += 1; return make.customer({ email: `person${count}@home.internal`, mobile: `97000${String(count).padStart(5, "0")}`, ...values }); };
const people = async (n) => { const list = []; for (let i = 0; i < n; i += 1) list.push(await person()); return list; };
const EMAIL = { channel: "EMAIL", name: "Diwali", audience: { type: "all" }, subject: "Hi {{firstName}}", heading: "Big sale", message: "Everything is cheaper at {{storeName}}." };
const SMS = { channel: "SMS", name: "Diwali", audience: { type: "all" }, message: "Hi {{firstName}}, big sale! {{storeLink}}" };
const post = (path, body, as = staff) => api.post(`${ADMIN}${path}`, { as, body });
const audience = async (rule, channel = "EMAIL") => (await post("/audience", { channel, audience: rule })).data;
const draft = async (values) => (await post("", values)).data;
const get = async (id) => (await api.get(`${ADMIN}/${id}`, { as: staff })).data;
const start = (id, expected) => post(`/${id}/send`, { expected });
const launch = async (values, expected) => {
  const made = await draft(values);
  const reply = await start(made.id, expected);
  assert.equal(reply.status, 200, reply.message);
  return made.id;
};
const reach = (id, status) => until(async () => { const c = await get(id); return c.status === status && c; }, `campaign to be ${status}`);
const rows = (id) => prisma.campaignRecipient.findMany({ where: { campaignId: id }, orderBy: { id: "asc" } });
const optOut = (user, values) => api.put("/api/marketing/preferences", { as: user, body: values });

describe("writing a campaign", () => {
  it("saves, changes and deletes a draft", async () => {
    const made = await post("", { ...EMAIL, button: "Shop", buttonUrl: "https://store.test/sale" });
    assert.deepEqual([made.status, made.data.status, made.data.audience, made.data.createdBy], [201, "DRAFT", { type: "all" }, `${staff.firstName} ${staff.lastName}`]);
    const { id } = made.data;
    const changed = await api.put(`${ADMIN}/${id}`, { as: staff, body: { ...EMAIL, name: "Holi", audience: { type: "lapsed", days: 60 } } });
    assert.deepEqual([changed.data.name, changed.data.audience, changed.data.button], ["Holi", { type: "lapsed", days: 60 }, null]);
    assert.ok((await api.get(ADMIN, { as: staff })).data.campaigns.some((c) => c.id === id));
    assert.equal((await api.delete(`${ADMIN}/${id}`, { as: staff })).status, 200);
    assert.equal((await api.get(`${ADMIN}/${id}`, { as: staff })).status, 404);
  });
  it("refuses anything unfinished or unsafe", async () => {
    const wrong = [
      { name: "" }, { channel: "FAX" }, { channel: "constructor" }, { channel: undefined }, { subject: "" }, { message: " " }, { message: "x".repeat(5001) }, { message: "{{password}}" }, { message: "{{unsubscribeLink}}" },
      { buttonUrl: "javascript:alert(1)" }, { buttonUrl: "store.test" }, { audience: undefined }, { audience: { type: "everyone" } }, { audience: { type: "constructor" } }, { audience: { type: "lapsed" } }, { audience: { type: "lapsed", days: 0 } },
    ];
    for (const change of wrong) for (const path of ["", ...(/name|audience/.test(Object.keys(change)[0]) ? [] : ["/preview"])]) {
      assert.equal((await post(path, { ...EMAIL, ...change })).status, 400, path + JSON.stringify(change).slice(0, 60));
    }
    assert.equal((await post("", { ...SMS, message: "x".repeat(481) })).status, 400);
    assert.equal((await post("/audience", { channel: "constructor", audience: { type: "all" } })).status, 400);
  });
  it("shows how it will look, harmlessly", async () => {
    const { data } = await post("/preview", { ...EMAIL, message: "<img src=x onerror=alert(1)>" });
    assert.equal(data.subject, "Hi Asha");
    assert.match(data.html, /&lt;img/);
    assert.match(data.html, /unsubscribe#/);
    assert.match((await post("/preview", SMS)).data.text, /^Hi Asha, big sale! http:\/\/store\.test$/);
  });
  it("sends a test to one person, 10 a minute at most", async () => {
    await people(2);
    assert.equal((await post("/test", { ...EMAIL, to: "me@example.com" })).data.status, "saved");
    assert.match((await readMail("campaign-test", "me@example.com")).eml, /\[Test\] Hi Asha/);
    await post("/test", { ...SMS, to: "98765 43210" });
    await readSms("campaign-test", "919876543210");
    for (const to of ["", "a@b.com,c@d.com"]) assert.equal((await post("/test", { ...EMAIL, to })).status, 400);
    assert.equal((await post("/test", { ...SMS, to: "12" })).status, 400);
    for (let i = 0; i < 5; i += 1) await post("/test", { ...EMAIL, to: "me@example.com" });
    assert.equal((await post("/test", { ...EMAIL, to: "me@example.com" })).status, 429);
  });
});

describe("who gets it", () => {
  it("only active customers who want offers, once each", async () => {
    const [yes, no] = await people(2);
    await person({ isEnabled: false });
    await make.staff("orders");
    await optOut(no, { email: false });
    assert.deepEqual(await audience({ type: "all" }), { matched: 2, optedOut: 1, noAddress: 0, demo: 0, recipients: 1 });
    assert.equal((await audience({ type: "all" }, "SMS")).recipients, 2, "they only said no to emails");
    await person({ mobile: null });
    await person({ mobile: `+91 ${yes.mobile}` });
    assert.deepEqual(await audience({ type: "all" }, "SMS"), { matched: 4, optedOut: 0, noAddress: 2, demo: 0, recipients: 2 });
  });
  it("buyers, past buyers and new customers", async () => {
    await settings("channels", { email: false, sms: false }); // no order emails
    const ago = (days) => new Date(Date.now() - days * make.DAY);
    const [recent, old, cancelled] = await people(3);
    await person({ createdAt: ago(100) });
    await make.order({ shopper: recent });
    const { id } = await make.order({ shopper: old });
    await prisma.order.update({ where: { id }, data: { createdAt: ago(50) } });
    await make.order({ shopper: cancelled, status: "CANCELLED" });
    const size = async (type, days) => (await audience({ type, days })).recipients;
    assert.deepEqual([await size("all"), await size("buyers"), await size("neverBought")], [4, 2, 2]);
    assert.deepEqual([await size("recentBuyers", 30), await size("recentBuyers", 60), await size("lapsed", 30), await size("lapsed", 60)], [1, 2, 1, 0]);
    assert.deepEqual([await size("newCustomers", 30), await size("newCustomers", 200)], [3, 4]);
  });
});

describe("sending", () => {
  it("reaches everyone once, with their own name and unsubscribe link", async () => {
    const [asha, ravi] = [await person({ firstName: "Asha" }), await person({ firstName: "Ravi" })];
    await realMail();
    const id = await launch(EMAIL, 2);
    const done = await reach(id, "COMPLETED");
    assert.deepEqual([done.total, done.counts.SENT, Boolean(done.finishedAt)], [2, 2, true]);
    assert.deepEqual(mail.messages.map((m) => m.to), [asha.email, ravi.email]);
    assert.match(mail.messages[0].text, /Subject: Hi Asha/);
    assert.match(mail.messages[1].text, /Subject: Hi Ravi/);
    const links = mail.messages.map((m) => /List-Unsubscribe:\s*<(.*?)>/s.exec(m.text)[1]);
    assert.notEqual(links[0], links[1]);
    const list = (await api.get(`${ADMIN}/${id}/recipients?status=SENT`, { as: staff })).data;
    assert.deepEqual([list.total, list.recipients.map((r) => r.to)], [2, [asha.email, ravi.email]]);
    assert.equal((await api.get(`${ADMIN}/${id}/recipients?status=FAILED`, { as: staff })).data.total, 0);
  });
  it("starts once on a double click", async () => {
    await people(3);
    await realMail();
    const { id } = await draft(EMAIL);
    const replies = await Promise.all([start(id, 3), start(id, 3)]);
    assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409]);
    await reach(id, "COMPLETED");
    assert.equal(mail.messages.length, 3);
  });
  it("asks again when the audience changed", async () => {
    await people(1);
    const { id } = await draft(EMAIL);
    await people(1);
    for (const expected of [1, undefined, "x"]) assert.equal((await start(id, expected)).status, 409);
    assert.deepEqual([(await get(id)).status, (await rows(id)).length], ["DRAFT", 0]);
    assert.equal((await start(id, "2")).status, 200);
    await reach(id, "COMPLETED");
  });
  it("needs someone to send to", async () => {
    const { id } = await draft(EMAIL);
    assert.equal((await start(id, 0)).status, 400);
    assert.equal((await get(id)).status, "DRAFT");
  });
  it("can't be changed, deleted or sent again afterwards", async () => {
    await people(1);
    const id = await launch(EMAIL, 1);
    await reach(id, "COMPLETED");
    const replies = [await api.put(`${ADMIN}/${id}`, { as: staff, body: EMAIL }), await api.delete(`${ADMIN}/${id}`, { as: staff }), await start(id, 1), await post(`/${id}/pause`), await post(`/${id}/resume`), await post(`/${id}/cancel`), await post(`/${id}/retry-failed`)];
    assert.deepEqual(replies.map((r) => r.status), Array(7).fill(409));
    assert.equal((await get(id)).counts.SAVED, 1);
  });
  it("only saves messages to demo customers", async () => {
    const demo = await make.customer({ mobile: "9600000001" });
    await realMail();
    await realSms();
    const [email, sms] = [await launch(EMAIL, 1), await launch(SMS, 1)];
    assert.deepEqual([(await reach(email, "COMPLETED")).counts.SAVED, (await reach(sms, "COMPLETED")).counts.SAVED], [1, 1]);
    assert.equal(mails(`campaign-${email}`, demo.email).length, 1);
    assert.deepEqual([mail.messages.length, company.requests.length], [0, 0]);
  });
  it("works for SMS too", async () => {
    const asha = await person({ firstName: "Asha http://x.example" });
    await realSms();
    const id = await launch({ ...SMS, templateId: "T7", message: "Hi {{firstName}}! Stop: {{unsubscribeLink}}" }, 1);
    assert.equal((await reach(id, "COMPLETED")).counts.SENT, 1);
    const { query } = company.requests[0];
    assert.deepEqual([query.numbers, query.template_id], [asha.mobile, "T7"]);
    assert.match(query.message, /^Hi Asha httpxexample! Stop: http:\/\/store\.test\/unsubscribe#\d+\.S\./);
  });
  it("won't start while something is in the way", async () => {
    await people(1);
    const [email, sms] = [await draft(EMAIL), await draft(SMS)];
    const blocked = async ({ id }, reason) => { const reply = await start(id, 1); assert.equal(reply.status, 409); assert.match(reply.message, reason); };
    await realMail({ redirectTo: "me@office.internal" });
    await blocked(email, /test inbox/);
    await realSms({ redirectTo: "9000000001" });
    await blocked(sms, /test phone/);
    await settings("sms/provider", { name: "msg91", secret: "k" });
    await blocked(sms, /template ID/);
    await realSms();
    process.env.BULK_SMS_HOURS = "0-0";
    await blocked(sms, /10 am and 9 pm/);
    process.env.BULK_SMS_HOURS = "0-24";
    await settings("channels", { email: false, sms: false });
    await blocked(email, /switched off/);
    await blocked(sms, /switched off/);
    assert.deepEqual([mail.messages.length, company.requests.length], [0, 0]);
  });
});

describe("while it's being sent", () => {
  /** Holds the SMS company's first answer, so the campaign is caught halfway. */
  const halfway = async (n) => {
    const list = await people(n);
    await realSms();
    let release;
    company.hold = new Promise((resolve) => { release = resolve; });
    const id = await launch(SMS, n);
    await until(() => company.requests.length === 1, "the first SMS");
    return { id, list, release: () => { company.hold = null; release(); } };
  };
  const settled = (id) => until(async () => !(await rows(id)).some((r) => r.status === "SENDING"), "the SMS under way");

  it("can be paused and carried on, without sending twice", async () => {
    const { id, list, release } = await halfway(3);
    assert.equal((await post(`/${id}/pause`)).data.status, "PAUSED");
    release();
    await settled(id);
    assert.deepEqual((await rows(id)).map((r) => r.status), ["SENT", "QUEUED", "QUEUED"]);
    assert.equal((await post(`/${id}/resume`)).status, 200);
    assert.equal((await reach(id, "COMPLETED")).counts.SENT, 3);
    assert.deepEqual(company.requests.map((r) => r.query.numbers), list.map((p) => p.mobile));
  });
  it("can be stopped for good", async () => {
    const { id, release } = await halfway(3);
    assert.equal((await post(`/${id}/cancel`)).data.status, "CANCELLED");
    release();
    await settled(id);
    assert.deepEqual((await rows(id)).map((r) => r.status), ["SENT", "SKIPPED", "SKIPPED"]);
    assert.equal((await post(`/${id}/resume`)).status, 409);
    assert.equal(company.requests.length, 1);
  });
  it("leaves nobody waiting when it's stopped while the provider is busy", async () => {
    const { id, release } = await halfway(2);
    company.mode = "busy";
    await post(`/${id}/cancel`);
    release();
    await settled(id);
    assert.deepEqual((await rows(id)).map((r) => r.status), ["SKIPPED", "SKIPPED"]);
  });
  it("skips people who said no or were blocked meanwhile", async () => {
    const { id, list, release } = await halfway(3);
    await optOut(list[1], { sms: false });
    await prisma.user.update({ where: { id: list[2].id }, data: { isEnabled: false } });
    release();
    const { counts } = await reach(id, "COMPLETED");
    assert.deepEqual([counts.SENT, counts.SKIPPED, company.requests.length], [1, 2, 1]);
  });
  it("marks what was under way as unsure after a restart, and sends the rest", async () => {
    const list = await people(2);
    const { id } = await draft(EMAIL);
    await prisma.campaignRecipient.createMany({ data: list.map((p, i) => ({ campaignId: id, userId: p.id, to: p.email, status: i ? "QUEUED" : "SENDING" })) });
    await prisma.campaign.update({ where: { id }, data: { status: "SENDING", startedAt: new Date(), total: 2 } });
    await sender.resumeCampaigns();
    await reach(id, "COMPLETED");
    assert.deepEqual((await rows(id)).map((r) => r.status), ["UNSURE", "SAVED"]);
  });
});

describe("when messages fail", () => {
  it("pauses when the mail server is busy or refuses the sign-in, and loses nobody", async () => {
    await people(2);
    await realMail();
    mail.mode = "busy";
    const id = await launch(EMAIL, 2);
    const paused = await reach(id, "PAUSED");
    assert.deepEqual([paused.counts.QUEUED, /Too many/.test(paused.pauseReason)], [2, true]);
    mail.mode = "ok";
    await realMail({ pass: "wrong" });
    await post(`/${id}/resume`);
    assert.equal((await reach(id, "PAUSED")).counts.QUEUED, 2);
    await realMail();
    await post(`/${id}/resume`);
    assert.equal((await reach(id, "COMPLETED")).counts.SENT, 2);
    assert.equal(mail.messages.length, 2);
  });
  it("tries refused ones again when asked", async () => {
    await people(2);
    await realMail();
    mail.mode = "refuse";
    const id = await launch(EMAIL, 2);
    assert.equal((await reach(id, "COMPLETED")).counts.FAILED, 2);
    mail.mode = "ok";
    assert.equal((await post(`/${id}/retry-failed`)).status, 200);
    assert.deepEqual([(await reach(id, "COMPLETED")).counts.SENT, mail.messages.length], [2, 2]);
    assert.equal((await post(`/${id}/retry-failed`)).status, 409);
    assert.equal((await get(id)).status, "COMPLETED");
  });
  it("never sends again when it isn't sure", async () => {
    await people(1);
    await realMail();
    mail.mode = "lost";
    const id = await launch(EMAIL, 1);
    assert.equal((await reach(id, "COMPLETED")).counts.UNSURE, 1);
    mail.mode = "ok";
    assert.equal((await post(`/${id}/retry-failed`)).status, 409);
    assert.equal(mail.messages.length, 1);
  });
  it("pauses after five failures in a row", async () => {
    await people(7);
    await realSms();
    company.mode = "refuse";
    const id = await launch(SMS, 7);
    const { counts, pauseReason } = await reach(id, "PAUSED");
    assert.deepEqual([counts.FAILED, counts.QUEUED, company.requests.length], [5, 2, 5]);
    assert.match(pauseReason, /5 messages in a row failed.*Not today/);
    await post(`/${id}/cancel`);
  });
});

describe("the list", () => {
  it("is shown in pages, whatever page is asked for", async () => {
    for (let i = 0; i < 21; i += 1) await draft(EMAIL);
    const open = async (page) => (await api.get(`${ADMIN}?page=${page}`, { as: staff }));
    assert.equal((await open(1)).data.campaigns.length, 20);
    assert.ok((await open(2)).data.campaigns.length >= 1);
    for (const page of ["0", "-1", "x", "1e30", "Infinity", "99999999999999999999"]) assert.equal((await open(page)).status, 200, page);
    const [{ id }] = (await open(1)).data.campaigns;
    assert.equal((await api.get(`${ADMIN}/${id}/recipients?page=1e30&status=NOPE`, { as: staff })).status, 200);
  });
});

describe("saying no to offers", () => {
  const preferences = async (user) => (await api.get("/api/marketing/preferences", { as: user })).data;
  const leave = (token) => api.post("/api/marketing/unsubscribe", { body: { token } });
  const tokenFor = async (channel) => {
    await prisma.user.updateMany({ where: { role: "CUSTOMER" }, data: { isEnabled: false } });
    const user = await person();
    const id = await launch(channel === "SMS" ? { ...SMS, message: "Stop: {{unsubscribeLink}}" } : EMAIL, 1);
    await reach(id, "COMPLETED");
    const text = channel === "SMS" ? await readSms(`campaign-${id}`, `91${user.mobile}`) : (await readMail(`campaign-${id}`, user.email)).html;
    return { user, token: /unsubscribe#([\w.-]+)/.exec(text)[1] };
  };
  it("works from the link in the message, without signing in", async () => {
    const { user, token } = await tokenFor("EMAIL");
    assert.deepEqual(await preferences(user), { email: true, sms: true });
    for (let i = 0; i < 2; i += 1) assert.deepEqual([(await leave(token)).status, await preferences(user)], [200, { email: false, sms: true }]);
  });
  it("works from an SMS too, for SMS only", async () => {
    const sms = await tokenFor("SMS");
    await leave(sms.token);
    assert.deepEqual(await preferences(sms.user), { email: true, sms: false });
  });
  it("works with the button of Gmail and others", async () => {
    const { user, token } = await tokenFor("EMAIL");
    const reply = await api.post(`/api/marketing/unsubscribe/one-click?token=${token}`, { raw: "List-Unsubscribe=One-Click", headers: { "Content-Type": "application/x-www-form-urlencoded" } });
    assert.deepEqual([reply.status, (await preferences(user)).email], [200, false]);
  });
  it("can't be done for someone else", async () => {
    const { user, token } = await tokenFor("EMAIL");
    const [id, channel, signature] = token.split(".");
    for (const bad of [undefined, "", "x", `${Number(id) + 1}.${channel}.${signature}`, `${id}.S.${signature}`, `${token}x`, [token, token]]) assert.equal((await leave(bad)).status, 400, String(bad));
    assert.equal((await api.get(`/api/marketing/unsubscribe?token=${token}`)).status, 404, "opening a link changes nothing");
    assert.deepEqual(await preferences(user), { email: true, sms: true });
  });
  it("can be changed on the account page", async () => {
    const user = await person();
    assert.deepEqual((await optOut(user, { email: false, sms: false })).data, { email: false, sms: false });
    assert.deepEqual((await optOut(user, { email: true })).data, { email: true, sms: false });
    assert.deepEqual((await optOut(user, { sms: "yes" })).data, { email: true, sms: false });
  });
});

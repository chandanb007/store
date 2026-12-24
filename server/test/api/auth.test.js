const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { startStore, newAddress } = require("../helpers/app");
const { mails, readMail } = require("../helpers/outbox");

let api;
let prisma;
let make;
before(async () => { ({ api, prisma, make } = await startStore({ emails: true })); });

let count = 0;
const newPerson = (values = {}) => { count += 1; return { firstName: "Neha", email: `new${count}@example.com`, password: "Secret-pass-1", ...values }; };
const signIn = (email, password = make.PASSWORD, options = {}) => api.post("/api/auth", { body: { email, password }, ...options });

describe("POST /api/auth/register", () => {
  it("makes a customer account and never sends the password back", async () => {
    const reply = await api.post("/api/auth/register", { body: newPerson({ email: "  Neha.K@Example.com ", mobile: "9812345678", lastName: "K" }) });
    assert.equal(reply.status, 201);
    assert.equal(reply.data.email, "neha.k@example.com");
    assert.equal(reply.data.role, "CUSTOMER");
    assert.deepEqual(reply.data.areas, []);
    assert.doesNotMatch(reply.bytes.toString(), /password"|\$2b\$/);
    const saved = await prisma.user.findUnique({ where: { email: "neha.k@example.com" } });
    assert.equal(await bcrypt.compare("Secret-pass-1", saved.password), true);
    assert.equal(bcrypt.getRounds(saved.password), 12);
  });
  it("sends a welcome email", async () => {
    const person = newPerson();
    await api.post("/api/auth/register", { body: person });
    assert.match((await readMail("welcome", person.email)).html, /Neha/);
  });
  it("can't be used to become the owner or staff", async () => {
    for (const extra of [{ role: "ADMIN" }, { permissions: "orders" }, { isEnabled: true }]) {
      const person = newPerson(extra);
      assert.equal((await api.post("/api/auth/register", { body: person })).status, 400);
      assert.equal(await prisma.user.count({ where: { email: person.email } }), 0);
    }
  });
  it("refuses an email or mobile that is already used", async () => {
    const taken = await make.customer({ mobile: "9000000001" });
    const sameEmail = await api.post("/api/auth/register", { body: newPerson({ email: taken.email.toUpperCase() }) });
    assert.equal(sameEmail.status, 400);
    assert.match(sameEmail.message, /email is already used/);
    const sameMobile = await api.post("/api/auth/register", { body: newPerson({ mobile: "9000000001" }) });
    assert.equal(sameMobile.status, 400);
    assert.match(sameMobile.message, /mobile is already used/);
  });
  it("explains what is wrong with the form", async () => {
    const cases = [[{ email: "nope" }, /valid email/], [{ password: "short" }, /at least 8/], [{ firstName: " " }, /first name/], [{ mobile: "12345" }, /10-digit/], [{ password: undefined }, /Choose a password/]];
    for (const [change, message] of cases) {
      const reply = await api.post("/api/auth/register", { body: newPerson(change) });
      assert.equal(reply.status, 400);
      assert.match(reply.message, message);
    }
  });
  it("allows 10 new accounts an hour from one network", async () => {
    const from = newAddress();
    for (let i = 0; i < 10; i += 1) await api.post("/api/auth/register", { from, body: {} });
    const reply = await api.post("/api/auth/register", { from, body: newPerson() });
    assert.equal(reply.status, 429);
    assert.ok(Number(reply.headers.get("retry-after")) > 0);
  });
});

describe("POST /api/auth (sign in)", () => {
  it("gives a token that works", async () => {
    const user = await make.customer();
    const reply = await signIn(user.email.toUpperCase());
    assert.equal(reply.status, 200);
    assert.equal(reply.data.user.id, user.id);
    assert.equal(reply.data.user.password, undefined);
    assert.equal((await api.get("/api/auth/me", { token: reply.data.token })).data.email, user.email);
  });
  it("tells staff which areas they have", async () => {
    const staff = await make.staff("orders", "coupons");
    assert.deepEqual((await signIn(staff.email)).data.user.areas, ["orders", "coupons"]);
  });
  it("answers a wrong password and an unknown email the same way", async () => {
    const user = await make.customer();
    const wrong = await signIn(user.email, "wrong-password");
    const unknown = await signIn("nobody@example.com", "wrong-password");
    assert.deepEqual([wrong.status, wrong.message], [401, "Invalid email or password"]);
    assert.deepEqual([unknown.status, unknown.message], [wrong.status, wrong.message]);
  });
  it("tells a blocked person they are blocked, but only with the right password", async () => {
    const user = await make.customer({ isEnabled: false });
    assert.equal((await signIn(user.email)).status, 403);
    assert.equal((await signIn(user.email, "wrong-password")).status, 401);
  });
  it("doesn't let in someone who hasn't chosen a password yet", async () => {
    const invited = await make.user({ role: "STAFF", password: "!" });
    for (const password of ["!", " ", "anything"]) assert.equal((await signIn(invited.email, password)).status, 401);
  });
  it("makes an old, weaker password hash stronger", async () => {
    const user = await make.customer();
    assert.equal(bcrypt.getRounds(user.password), 4);
    const reply = await signIn(user.email);
    assert.equal(reply.status, 200);
    assert.equal(bcrypt.getRounds((await prisma.user.findUnique({ where: { id: user.id } })).password), 12);
    assert.equal((await api.get("/api/auth/me", { token: reply.data.token })).status, 200);
  });
  it("stops guessing one account's password after 10 tries, from anywhere", async () => {
    const user = await make.customer();
    for (let i = 0; i < 10; i += 1) assert.equal((await signIn(user.email, "wrong-password")).status, 401);
    assert.equal((await signIn(user.email)).status, 429);
    assert.equal((await signIn((await make.customer()).email)).status, 200, "others can still sign in");
  });
  it("stops one network after 30 failed tries", async () => {
    const from = newAddress();
    await Promise.all(Array.from({ length: 30 }, () => api.post("/api/auth", { from, body: { email: "not an email" } })));
    assert.equal((await signIn((await make.customer()).email, undefined, { from })).status, 429);
  });
  it("doesn't count successful sign-ins", async () => {
    const user = await make.customer();
    const from = newAddress();
    await signIn(user.email, undefined, { from });
    await Promise.all(Array.from({ length: 9 }, () => signIn(user.email, undefined, { from })));
    for (let i = 0; i < 2; i += 1) assert.equal((await signIn(user.email, undefined, { from })).status, 200);
  });
});

describe("tokens", () => {
  const me = (token) => api.get("/api/auth/me", { token });
  it("refuses one that is expired, unsigned or signed by someone else", async () => {
    const user = await make.customer();
    const claims = jwt.decode(user.token);
    delete claims.exp;
    delete claims.iat;
    assert.equal((await me(jwt.sign(claims, process.env.JWT_SECRET))).status, 200, "the same claims, signed properly");
    assert.equal((await me(jwt.sign(claims, process.env.JWT_SECRET, { expiresIn: -10 }))).status, 401);
    assert.equal((await me(jwt.sign(claims, "another-secret-another-secret-12345"))).status, 401);
    assert.equal((await me(jwt.sign(claims, "", { algorithm: "none" }))).status, 401);
    assert.equal((await me(jwt.sign(claims, process.env.JWT_SECRET, { algorithm: "HS512" }))).status, 401);
  });
  it("stop working as soon as someone is blocked", async () => {
    const user = await make.customer();
    await prisma.user.update({ where: { id: user.id }, data: { isEnabled: false } });
    assert.equal((await me(user.token)).status, 401);
  });
  it("take the role from the database, not from the token", async () => {
    const staff = await make.staff("orders");
    assert.equal((await api.get("/api/admin/orders", { as: staff })).status, 200);
    await prisma.user.update({ where: { id: staff.id }, data: { role: "CUSTOMER" } });
    assert.equal((await api.get("/api/admin/orders", { as: staff })).status, 403);
  });
});

describe("/api/auth/me", () => {
  it("GET shows the profile without the password", async () => {
    const user = await make.customer({ mobile: "9000000002" });
    const { data } = await api.get("/api/auth/me", { as: user });
    assert.deepEqual(Object.keys(data).sort(), ["areas", "email", "firstName", "id", "lastName", "mobile", "photo", "role"]);
    assert.equal(data.mobile, "9000000002");
  });
  it("PATCH changes only what was sent", async () => {
    const user = await make.customer({ mobile: "9000000003" });
    const reply = await api.patch("/api/auth/me", { as: user, body: { firstName: "  Ravi " } });
    assert.equal(reply.status, 200);
    assert.deepEqual([reply.data.firstName, reply.data.mobile], ["Ravi", "9000000003"]);
    assert.equal((await api.patch("/api/auth/me", { as: user, body: { mobile: "" } })).data.mobile, null);
  });
  it("PATCH can't change the role or email, or save nonsense", async () => {
    const user = await make.customer();
    for (const body of [{ role: "ADMIN" }, { email: "x@example.com" }, { permissions: "orders" }, { mobile: "123" }, { firstName: "" }, {}]) {
      assert.equal((await api.patch("/api/auth/me", { as: user, body })).status, 400, JSON.stringify(body));
    }
    const saved = await prisma.user.findUnique({ where: { id: user.id } });
    assert.deepEqual([saved.role, saved.email], ["CUSTOMER", user.email]);
  });
});

describe("POST /api/auth/password", () => {
  const change = (user, currentPassword, newPassword) => api.post("/api/auth/password", { as: user, body: { currentPassword, newPassword } });
  it("changes it and signs out every other device", async () => {
    const user = await make.customer();
    const reply = await change(user, make.PASSWORD, "Brand-new-pass-2");
    assert.equal(reply.status, 200);
    assert.equal((await api.get("/api/auth/me", { as: user })).status, 401, "the old token");
    assert.equal((await api.get("/api/auth/me", { token: reply.data.token })).status, 200, "this device's new token");
    assert.equal((await signIn(user.email)).status, 401);
    assert.equal((await signIn(user.email, "Brand-new-pass-2")).status, 200);
  });
  it("needs the current password and a different, long enough new one", async () => {
    const user = await make.customer();
    assert.match((await change(user, "wrong-password", "Brand-new-pass-2")).message, /current password is not correct/);
    assert.match((await change(user, make.PASSWORD, make.PASSWORD)).message, /different/);
    assert.match((await change(user, make.PASSWORD, "short")).message, /at least 8/);
    assert.equal((await api.get("/api/auth/me", { as: user })).status, 200, "still signed in");
  });
  it("stops guessing the current password after 10 tries", async () => {
    const user = await make.customer();
    for (let i = 0; i < 10; i += 1) assert.equal((await change(user, "wrong-password", "Brand-new-pass-2")).status, 400);
    assert.equal((await change(user, make.PASSWORD, "Brand-new-pass-2")).status, 429);
  });
});

describe("forgotten passwords", () => {
  const forgot = (email) => api.post("/api/auth/forgot-password", { body: { email } });
  const reset = (token, password = "Reset-pass-3") => api.post("/api/auth/reset-password", { body: { token, password } });
  const linkFor = async (user) => {
    assert.equal((await forgot(user.email)).status, 200);
    return decodeURIComponent(/#token=([^"&<\s]+)/.exec((await readMail("passwordReset", user.email)).html)[1]);
  };
  it("emails a link that sets a new password, once", async () => {
    const user = await make.customer();
    const token = await linkFor(user);
    const reply = await reset(token);
    assert.equal(reply.status, 200);
    assert.equal(reply.data.email, user.email);
    assert.equal((await signIn(user.email, "Reset-pass-3")).status, 200);
    assert.equal((await api.get("/api/auth/me", { as: user })).status, 401, "devices with the old password are signed out");
    assert.equal((await reset(token, "Another-pass-4")).status, 400, "used already");
  });
  it("doesn't reveal who has an account", async () => {
    const known = await forgot((await make.customer()).email);
    const unknown = await forgot("not-a-customer@example.com");
    assert.deepEqual(unknown.json, known.json);
    assert.equal(unknown.status, known.status);
  });
  it("sends nothing to a blocked account", async () => {
    const blocked = await make.customer({ isEnabled: false });
    const other = await make.customer();
    await forgot(blocked.email);
    await forgot(other.email);
    await readMail("passwordReset", other.email); // asked for later, already here
    assert.equal(mails("passwordReset", blocked.email).length, 0);
  });
  it("refuses an expired or made-up link", async () => {
    const { passwordSetupToken } = require("../../src/services/authService");
    const user = await make.customer();
    assert.equal((await reset(passwordSetupToken(user, "-1m"))).status, 400);
    assert.equal((await reset("made-up")).status, 400);
    assert.equal((await reset(user.token)).status, 400, "a sign-in token isn't a reset link");
    assert.equal((await signIn(user.email)).status, 200, "the password didn't change");
  });
  it("can't be used to sign in with the link itself", async () => {
    const { passwordSetupToken } = require("../../src/services/authService");
    assert.equal((await api.get("/api/auth/me", { token: passwordSetupToken(await make.customer(), "30m") })).status, 401);
  });
  it("sends at most 3 emails an hour to one address", async () => {
    const { email } = await make.customer();
    for (let i = 0; i < 3; i += 1) assert.equal((await forgot(email)).status, 200);
    assert.equal((await forgot(email)).status, 429);
  });
});

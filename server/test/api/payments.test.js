const { describe, it, before, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const { startStore, until } = require("../helpers/app");
const { startRazorpay } = require("../helpers/razorpay");

let razorpay;
let api;
let prisma;
let make;
let staff;
let owner;
let online;
before(async () => {
  razorpay = await startRazorpay();
  ({ api, prisma, make } = await startStore({ settings: razorpay.settings() }));
  online = require("../../src/services/payments/onlinePayment");
  staff = await make.staff("orders");
  owner = await make.owner();
});
beforeEach(() => { razorpay.mode = "ok"; razorpay.refunds = "processed"; });

const url = (order, rest = "") => `/api/payments/${order.orderNumber}${rest}`;
const start = (order, as = order.shopper) => api.post(url(order, "/start"), { as });
const confirm = (order, payment, as = order.shopper) => api.post(url(order, "/confirm"), { as, body: { paymentId: payment.id, signature: payment.signature } });
const reload = (order) => make.loadOrder({ id: order.id });
const webhook = (...message) => api.post("/api/payments/webhook", razorpay.message(...message));
const cancel = (order) => api.patch(`/api/order/${order.id}/status`, { as: order.shopper });
/** An order to pay online, with Razorpay's order number in `gateway`. */
const unpaid = async (values) => {
  const order = await make.order({ paymentMethod: "RAZORPAY", ...values });
  const { data } = await start(order);
  return { ...order, gateway: data.checkout.order_id };
};
const paid = async (values) => {
  const order = await unpaid(values);
  assert.equal((await confirm(order, razorpay.pay(order.gateway))).data.state, "paid");
  return { ...(await reload(order)), shopper: order.shopper };
};
const age = (order, minutes) => prisma.order.update({ where: { id: order.id }, data: { createdAt: new Date(Date.now() - minutes * 60000) } });
/** What the server does every minute, now. */
const everyMinute = async (done) => { online.startSweeping(); return until(done, "the check that runs every minute"); };

describe("paying online", () => {
  it("opens Razorpay with the order's own amount", async () => {
    const order = await make.order({ paymentMethod: "RAZORPAY", lines: [[await make.product({ price: 750 }), 2]] });
    const { data } = await start(order);
    assert.equal(data.state, "unpaid");
    assert.deepEqual([data.checkout.amount, data.checkout.currency, data.checkout.key], [160000, "INR", razorpay.KEY_ID]);
    assert.doesNotMatch(JSON.stringify(data), new RegExp(razorpay.KEY_SECRET));
    const again = await start(order);
    assert.equal(again.data.checkout.order_id, data.checkout.order_id, "a second try pays the same order");
  });
  it("two tabs at once share one payment", async () => {
    const order = await make.order({ paymentMethod: "RAZORPAY" });
    const [a, b] = await Promise.all([start(order), start(order)]);
    assert.equal(a.data.checkout.order_id, b.data.checkout.order_id);
  });
  it("counts as paid once Razorpay has the money", async () => {
    const order = await unpaid();
    const { data } = await confirm(order, razorpay.pay(order.gateway));
    assert.equal(data.state, "paid");
    const saved = await reload(order);
    assert.deepEqual([saved.status, saved.payment.paymentStatus, saved.payment.isTest, saved.payment.remarks], ["PAID", "SUCCESS", true, "UPI"]);
    assert.equal((await start(order)).data.state, "paid", "can't be paid twice");
  });
  it("doesn't believe a forged confirmation", async () => {
    const order = await unpaid();
    const other = await unpaid();
    const theirs = razorpay.pay(other.gateway);
    for (const payment of [{ id: "pay_fake", signature: "0".repeat(64) }, theirs, { id: theirs.id }, {}]) assert.equal((await confirm(order, payment)).status, 400);
    assert.equal((await reload(order)).payment.paymentStatus, "PENDING");
  });
  it("waits while the money hasn't been captured", async () => {
    const order = await unpaid();
    const { data } = await confirm(order, razorpay.pay(order.gateway, { status: "authorized" }));
    assert.deepEqual([data.state, data.attempt], ["unpaid", "authorized"]);
    assert.equal((await reload(order)).status, "PENDING");
  });
  it("doesn't accept another amount or currency", async () => {
    for (const wrong of [{ amount: 100 }, { currency: "USD" }]) {
      const order = await unpaid();
      await confirm(order, razorpay.pay(order.gateway, wrong));
      assert.equal((await reload(order)).payment.paymentStatus, "PENDING", JSON.stringify(wrong));
    }
  });
  it("is only for the customer's own online orders", async () => {
    const order = await unpaid();
    for (const as of [await make.customer(), staff, owner]) {
      assert.equal((await api.get(url(order), { as })).status, 404);
      assert.equal((await start(order, as)).status, 404);
      assert.equal((await confirm(order, razorpay.pay(order.gateway), as)).status, 404);
    }
    const cash = await make.order();
    assert.equal((await start(cash)).status, 404);
  });
  it("GET says where the payment stands", async () => {
    const order = await unpaid();
    const { data } = await api.get(url(order), { as: order.shopper });
    assert.deepEqual([data.state, data.amount, data.isTest], ["unpaid", order.grandTotal, true]);
    assert.ok(new Date(data.payUntil) > new Date());
  });
  it("says so when Razorpay can't be reached, and works again later", async () => {
    const order = await make.order({ paymentMethod: "RAZORPAY" });
    razorpay.mode = "down";
    const reply = await start(order);
    assert.equal(reply.status, 502);
    assert.match(reply.message, /try again/);
    razorpay.mode = "ok";
    assert.equal((await start(order)).status, 200);
  });
  it("lets a customer have 3 unpaid orders", async () => {
    const shopper = await make.customer();
    for (let i = 0; i < 3; i += 1) await make.order({ shopper, paymentMethod: "RAZORPAY" });
    await assert.rejects(make.order({ shopper, paymentMethod: "RAZORPAY" }), /3 orders waiting for payment/);
    await make.order({ shopper }); // cash still works
  });
});

describe("POST /api/payments/webhook", () => {
  const captured = (payment) => ["payment.captured", { payment: { entity: payment } }];
  it("records a payment, however often it is told", async () => {
    const order = await unpaid();
    const payment = razorpay.pay(order.gateway);
    const replies = await Promise.all([1, 2, 3].map(() => webhook(...captured(payment))));
    assert.deepEqual(replies.map((r) => r.status), [200, 200, 200]);
    const saved = await reload(order);
    assert.equal(saved.status, "PAID");
    assert.equal(saved.orderStatusHistory.filter((h) => h.status === "PAID").length, 1);
  });
  it("refuses a message that isn't signed by Razorpay", async () => {
    const order = await unpaid();
    const payment = razorpay.pay(order.gateway);
    assert.equal((await webhook(...captured(payment), "another-secret")).status, 400);
    const message = razorpay.message(...captured(payment));
    assert.equal((await api.post("/api/payments/webhook", { ...message, raw: message.raw.replace("INR", "INR ") })).status, 400, "changed on the way");
    assert.equal((await api.post("/api/payments/webhook", { body: {} })).status, 400);
    assert.equal((await reload(order)).payment.paymentStatus, "PENDING");
  });
  it("accepts messages it has no use for", async () => {
    assert.equal((await webhook("payment.downtime.started", {})).status, 200);
    assert.equal((await webhook("payment.captured", { payment: { entity: { id: "pay_x", order_id: "order_unknown", status: "captured" } } })).status, 200);
  });
});

describe("orders that aren't paid in time", () => {
  it("are cancelled after 30 minutes, and give back stock and coupon", async () => {
    const lamp = await make.product({ qty: 5 });
    const coupon = await make.coupon({ usageLimit: 1 });
    const order = await unpaid({ lines: [[lamp, 2]], couponCode: coupon.code });
    const fresh = await unpaid();
    await age(order, 32);
    await age(fresh, 20);
    await everyMinute(async () => (await reload(order)).status === "CANCELLED");
    assert.equal(await make.stockOf(lamp), 5);
    assert.equal((await prisma.coupon.findUnique({ where: { id: coupon.id } })).usedCount, 0);
    assert.equal((await reload(fresh)).status, "PENDING");
    assert.equal((await start(order)).data.state, "cancelled");
  });
  it("are kept when they were paid but the page was closed", async () => {
    const order = await unpaid();
    razorpay.pay(order.gateway);
    await age(order, 40);
    await everyMinute(async () => (await reload(order)).status === "PAID");
  });
  it("are never cancelled while Razorpay can't be asked", async () => {
    const order = await unpaid();
    await age(order, 60);
    razorpay.mode = "down";
    const asked = razorpay.calls.length;
    await everyMinute(() => razorpay.calls.length > asked);
    await new Promise((resolve) => { setTimeout(resolve, 200); });
    assert.equal((await reload(order)).status, "PENDING");
    razorpay.mode = "ok";
    await everyMinute(async () => (await reload(order)).status === "CANCELLED");
  });
  it("money that arrives after cancelling is sent back", async () => {
    const order = await unpaid();
    await cancel(order);
    await webhook("payment.captured", { payment: { entity: razorpay.pay(order.gateway) } });
    const saved = await reload(order);
    assert.deepEqual([saved.status, saved.payment.paymentStatus], ["CANCELLED", "REFUNDED"]);
    assert.deepEqual(saved.payment.refunds.map((r) => [r.amount, r.status]), [[order.grandTotal, "PROCESSED"]]);
  });
});

describe("the store and online orders", () => {
  const save = (order, body) => api.patch(`/api/admin/orders/${order.id}`, { as: staff, body });
  it("can't mark one as paid, or work on it before it is", async () => {
    const order = await unpaid();
    for (const body of [{ paymentStatus: "SUCCESS" }, { status: "PAID" }, { status: "SHIPPED" }, { discount: 50 }]) assert.equal((await save(order, body)).status, 400, JSON.stringify(body));
    assert.equal((await save(order, { status: "CANCELLED" })).status, 200);
    const done = await paid();
    assert.equal((await save(done, { paymentStatus: "REFUNDED" })).status, 400);
    assert.equal((await save(done, { status: "PROCESSING" })).status, 200);
  });
  it("cancelling a paid order refunds all of it, once", async () => {
    for (const how of [(o) => cancel(o), (o) => save(o, { status: "CANCELLED" })]) {
      const lamp = await make.product({ qty: 5 });
      const coupon = await make.coupon();
      const order = await paid({ lines: [[lamp, 2]], couponCode: coupon.code });
      const made = razorpay.refundsMade.size;
      await Promise.all([how(order), how(order)]);
      const saved = await reload(order);
      assert.deepEqual([saved.status, saved.payment.paymentStatus, saved.payment.refundedAmount], ["CANCELLED", "REFUNDED", order.grandTotal]);
      assert.equal(razorpay.refundsMade.size, made + 1);
      assert.equal([...razorpay.refundsMade.values()].at(-1).amount, order.grandTotal * 100);
      assert.equal(await make.stockOf(lamp), 5);
      assert.equal((await prisma.coupon.findUnique({ where: { id: coupon.id } })).usedCount, 0, "the coupon is given back");
    }
  });
  it("customers can't cancel once packing has started", async () => {
    const order = await paid();
    await save(order, { status: "PROCESSING" });
    assert.equal((await cancel(order)).status, 400);
  });
});

describe("refunds that go wrong", () => {
  const refused = async () => {
    const order = await paid();
    razorpay.refunds = "refuse";
    await cancel(order);
    razorpay.refunds = "processed";
    const saved = await reload(order);
    assert.deepEqual([saved.payment.refunds[0].status, saved.payment.refundedAmount], ["FAILED", 0]);
    assert.match(saved.payment.refunds[0].error, /enough balance/);
    return saved;
  };
  const resolve = (order, action) => api.post(`/api/admin/payments/refunds/${order.payment.refunds[0].id}/${action}`, { as: staff });

  it("show up in the orders list, and can be sent again once", async () => {
    const order = await refused();
    const failed = async () => (await api.get("/api/admin/orders?paymentStatus=REFUND_FAILED", { as: staff })).data.orders.map((o) => o.id);
    assert.ok((await failed()).includes(order.id));
    const replies = await Promise.all([resolve(order, "retry"), resolve(order, "retry")]);
    assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409]);
    const saved = await reload(order);
    assert.deepEqual([saved.payment.paymentStatus, saved.payment.refundedAmount], ["REFUNDED", order.grandTotal]);
    assert.ok(!(await failed()).includes(order.id));
  });
  it("can be recorded as paid another way", async () => {
    const order = await refused();
    const made = razorpay.refundsMade.size;
    assert.equal((await resolve(order, "paid")).status, 200);
    assert.equal((await reload(order)).payment.paymentStatus, "REFUNDED");
    assert.equal(razorpay.refundsMade.size, made, "nothing more was sent");
    assert.equal((await resolve(order, "retry")).status, 409);
  });
  it("are sent once, even if Razorpay's answer gets lost", async () => {
    const order = await paid();
    const made = razorpay.refundsMade.size;
    razorpay.refunds = "lost";
    await cancel(order);
    const [refund] = (await reload(order)).payment.refunds;
    assert.equal(refund.status, "QUEUED");
    razorpay.refunds = "processed";
    await prisma.paymentRefund.update({ where: { id: refund.id }, data: { createdAt: new Date(Date.now() - 60000) } });
    await everyMinute(async () => (await reload(order)).payment.refunds[0].status === "PROCESSED");
    assert.equal(razorpay.refundsMade.size, made + 1);
  });
  it("are reported later by the bank", async () => {
    const order = await paid();
    razorpay.refunds = "pending";
    await cancel(order);
    const [refund] = (await reload(order)).payment.refunds;
    assert.equal(refund.status, "PENDING");
    await webhook("refund.failed", { refund: { entity: { id: refund.gatewayRefundId } } });
    const saved = await reload(order);
    assert.deepEqual([saved.payment.refunds[0].status, saved.payment.refundedAmount, saved.payment.paymentStatus], ["FAILED", 0, "SUCCESS"]);
  });
});

describe("returns of online orders", () => {
  const returned = async () => {
    const order = await paid({ lines: [[await make.product({ price: 600 }), 1]] });
    await api.patch(`/api/admin/orders/${order.id}`, { as: staff, body: { status: "DELIVERED" } });
    const form = new FormData();
    form.set("data", JSON.stringify({ items: [{ orderItemId: order.items[0].id, qty: 1 }], reason: "CHANGED_MIND" }));
    const { data } = await api.post(`/api/returns/order/${order.id}`, { as: order.shopper, form });
    return { order, id: data.id };
  };
  const act = (id, name, body = {}) => api.post(`/api/admin/returns/${id}/${name}`, { as: staff, body });

  it("need the store's address first", async () => {
    const { id } = await returned();
    const reply = await act(id, "approve");
    assert.equal(reply.status, 400);
    assert.match(reply.message, /Invoices & GST/);
  });
  it("can be refunded the way the customer paid", async () => {
    const { order, id } = await returned();
    await prisma.returnRequest.update({ where: { id }, data: { status: "APPROVED" } });
    razorpay.refunds = "refuse";
    const no = await act(id, "refund", { amount: 600, method: "RAZORPAY" });
    assert.equal(no.status, 400);
    assert.match(no.message, /wasn't sent/);
    assert.equal((await prisma.returnRequest.findUnique({ where: { id } })).status, "APPROVED", "still open");
    razorpay.refunds = "processed";
    assert.equal((await act(id, "refund", { amount: 600, method: "RAZORPAY" })).status, 200);
    const { payment } = await reload(order);
    assert.deepEqual([payment.refundedAmount, payment.paymentStatus], [600, "SUCCESS"]);
    assert.equal([...razorpay.refundsMade.values()].at(-1).amount, 60000);
  });
});

describe("/api/admin/payments/settings", () => {
  const put = (body) => api.put("/api/admin/payments/settings", { as: owner, body });
  const good = () => ({ cod: true, online: true, keyId: razorpay.KEY_ID, keySecret: razorpay.KEY_SECRET });
  it("never sends the secrets back, and stores them encrypted", async () => {
    const reply = await put({ ...good(), webhookSecret: razorpay.WEBHOOK_SECRET });
    assert.equal(reply.status, 200);
    const shown = await api.get("/api/admin/payments/settings", { as: owner });
    assert.deepEqual([shown.data.mode, shown.data.hasSecret, shown.data.hasWebhookSecret], ["test", true, true]);
    const file = fs.readFileSync(process.env.PAYMENT_SETTINGS_FILE, "utf8");
    for (const text of [shown.bytes.toString(), reply.bytes.toString(), file]) {
      assert.ok(!text.includes(razorpay.KEY_SECRET));
      assert.ok(!text.includes(razorpay.WEBHOOK_SECRET));
    }
  });
  it("checks the keys with Razorpay, and saves nothing when they're wrong", async () => {
    assert.match((await put({ ...good(), keySecret: "wrong" })).message, /didn't accept/);
    assert.equal((await put({ ...good(), keyId: "rzp_test_Other" })).status, 400, "a new key needs its own secret");
    razorpay.mode = "down";
    assert.equal((await put(good())).status, 502);
    razorpay.mode = "ok";
    const order = await make.order({ paymentMethod: "RAZORPAY" });
    assert.equal((await start(order)).status, 200, "the old keys still work");
  });
  it("refuses settings that make no sense", async () => {
    for (const body of [{ ...good(), cod: false, online: false }, { ...good(), keyId: "my-key" }, { ...good(), cod: "yes" }, {}]) assert.equal((await put(body)).status, 400, JSON.stringify(body));
  });
  it("decides what the checkout offers", async () => {
    const shopper = await make.customer();
    const offered = async () => (await api.get("/api/checkout", { as: shopper })).data.paymentMethods;
    assert.deepEqual(await offered(), ["COD", "RAZORPAY"]);
    await put({ cod: false, online: true });
    assert.deepEqual(await offered(), ["RAZORPAY"]);
    await assert.rejects(make.order(), /isn't available right now/);
    await put({ cod: true, online: false });
    assert.deepEqual(await offered(), ["COD"]);
    await assert.rejects(make.order({ paymentMethod: "RAZORPAY" }), /isn't available right now/);
  });
});

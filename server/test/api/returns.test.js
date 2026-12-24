const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const sharp = require("sharp");
const fs = require("fs");
const { startStore } = require("../helpers/app");

const SELLER = { name: "Test Store", address: "1 Market Road, Pune", state: "Maharashtra", email: "shop@example.com", phone: "9876543210", invoiceNote: "", signatory: "", gstRegistered: false, gstin: "", defaultRate: null };
let api;
let prisma;
let make;
let staff;
let photo;
before(async () => {
  ({ api, prisma, make } = await startStore({ settings: { "business.json": SELLER } }));
  staff = await make.staff("orders");
  photo = await sharp({ create: { width: 60, height: 40, channels: 3, background: "#a06020" } }).png().toBuffer();
});

/** Asks for a return. photos: how many, or a list of [bytes, type]. */
const ask = (order, { as = order.shopper, photos = 0, qty = 1, ...values } = {}) => {
  const form = new FormData();
  form.set("data", JSON.stringify({ items: [{ orderItemId: order.items[0].id, qty }], reason: "CHANGED_MIND", ...values }));
  const files = Array.isArray(photos) ? photos : Array.from({ length: photos }, () => [photo, "image/png"]);
  files.forEach(([bytes, type], i) => form.append("photos", new Blob([bytes], { type }), `photo${i}.png`));
  return api.post(`/api/returns/order/${order.id}`, { as, form });
};
const act = (id, name, body = {}, as = staff) => api.post(`/api/admin/returns/${id}/${name}`, { as, body });
const delivered = (values) => make.order({ status: "DELIVERED", ...values });
/** Pretends the order was delivered this many days ago. */
const deliveredDaysAgo = (order, days) => prisma.orderStatusHistory.updateMany({ where: { orderId: order.id, status: "DELIVERED" }, data: { createdAt: new Date(Date.now() - days * make.DAY) } });
const requested = async (values, options) => {
  const order = await delivered(values);
  const reply = await ask(order, options);
  assert.equal(reply.status, 201, reply.message);
  return { order, id: reply.data.id };
};
const approved = async (values, options) => {
  const made = await requested(values, options);
  assert.equal((await act(made.id, "approve")).status, 200);
  return made;
};

describe("asking for a return", () => {
  it("works for a delivered order, and shows in the customer's orders", async () => {
    const order = await delivered({ lines: [[await make.product(), 2]] });
    const seen = async () => (await api.get("/api/order", { as: order.shopper })).data[0];
    assert.equal((await seen()).returnInfo.left[order.items[0].id], 2);
    const { status, data } = await ask(order, { qty: 1, upiId: "asha@okbank", note: "Too big" });
    assert.equal(status, 201);
    assert.deepEqual([data.status, data.reason], ["REQUESTED", "Changed my mind"]);
    const after_ = await seen();
    assert.equal(after_.returns[0].number, data.number);
    assert.equal(after_.returnInfo, null, "one at a time");
    assert.equal((await ask(order)).status, 409);
  });
  it("needs a delivered order of the customer's own", async () => {
    assert.equal((await ask(await make.order({ status: "SHIPPED" }))).status, 400);
    const order = await delivered();
    for (const as of [await make.customer(), staff]) assert.equal((await ask(order, { as })).status, 404);
  });
  it("needs a photo when something is wrong with the item", async () => {
    const order = await delivered();
    for (const reason of ["DAMAGED", "FAULTY", "WRONG_ITEM"]) assert.match((await ask(order, { reason })).message, /photo/);
    assert.equal((await ask(order, { reason: "DAMAGED", photos: 1 })).status, 201);
  });
  it("refuses what it can't understand", async () => {
    const order = await delivered();
    const other = await delivered();
    const cases = [
      { reason: "BORED" }, { reason: undefined }, { items: [] }, { items: "all" }, { qty: 0 }, { qty: 2 }, { qty: 1.5 }, { upiId: "not a upi" }, { note: "x".repeat(1001) }, { note: 5 },
      { items: [{ orderItemId: other.items[0].id, qty: 1 }] }, { items: [{ orderItemId: order.items[0].id, qty: 1 }, { orderItemId: order.items[0].id, qty: 1 }] },
    ];
    for (const values of cases) assert.equal((await ask(order, values)).status, 400, JSON.stringify(values).slice(0, 80));
    assert.equal((await api.post(`/api/returns/order/${order.id}`, { as: order.shopper, body: {} })).status, 400);
    assert.equal(await prisma.returnRequest.count({ where: { orderId: order.id } }), 0);
  });
  it("refuses files that aren't photos", async () => {
    const order = await delivered();
    assert.equal((await ask(order, { photos: [[Buffer.from("<svg/>"), "image/svg+xml"]] })).status, 400);
    assert.equal((await ask(order, { photos: [[Buffer.from("not a picture"), "image/png"]] })).status, 400, "only pretends to be one");
    assert.equal((await ask(order, { photos: 5 })).status, 400, "too many");
  });
  it("stops when the time is over", async () => {
    // Until policies are published: 7 days, or 2 for reporting damage but never less than the 7.
    const late = await delivered();
    await deliveredDaysAgo(late, 9);
    assert.match((await ask(late)).message, /can't be returned any more/);
    const justInTime = await delivered();
    await deliveredDaysAgo(justInTime, 7);
    assert.equal((await ask(justInTime)).status, 201);
  });
  it("two requests sent together make one return", async () => {
    const order = await delivered({ lines: [[await make.product(), 1]] });
    const replies = await Promise.all([ask(order), ask(order)]);
    assert.deepEqual(replies.map((r) => r.status).sort(), [201, 409]);
  });
  it("can be cancelled by its customer, which allows a new one", async () => {
    const { order, id } = await requested({}, { photos: 1, reason: "DAMAGED", upiId: "asha@okbank" });
    assert.equal((await api.post(`/api/returns/${id}/cancel`, { as: await make.customer() })).status, 404);
    assert.equal((await api.post(`/api/returns/${id}/cancel`, { as: order.shopper })).status, 200);
    const saved = await prisma.returnRequest.findUnique({ where: { id } });
    assert.deepEqual([saved.status, saved.upiId, saved.photos], ["CANCELLED", null, ""]);
    assert.equal((await api.post(`/api/returns/${id}/cancel`, { as: order.shopper })).status, 400);
    assert.equal((await ask(order)).status, 201);
  });
  it("shows photos to the customer and the orders team only", async () => {
    const { order, id } = await requested({}, { photos: 2, reason: "DAMAGED" });
    const open = (as, index = 0) => api.get(`/api/returns/${id}/photos/${index}`, { as });
    const reply = await open(order.shopper);
    assert.equal(reply.headers.get("content-type"), "image/jpeg");
    assert.equal((await sharp(reply.bytes).metadata()).format, "jpeg");
    assert.equal((await open(staff, 1)).status, 200);
    assert.equal((await open(order.shopper, 2)).status, 404);
    assert.equal((await open(await make.customer())).status, 404);
    assert.equal((await open(await make.staff("products"))).status, 404);
    assert.ok(fs.readdirSync(process.env.RETURN_PHOTOS_DIR).length >= 2, "kept outside /uploads");
  });
});

describe("the store's side", () => {
  it("lists returns by what they are waiting for", async () => {
    const { order, id } = await requested();
    const find = async (tab) => (await api.get(`/api/admin/returns?tab=${tab}&search=${order.orderNumber}`, { as: staff })).data.returns.map((r) => r.id);
    assert.deepEqual([await find("new"), await find("waiting"), await find("open")], [[id], [], [id]]);
    const waiting = async () => (await api.get("/api/admin/returns/count", { as: staff })).data.waiting;
    const before_ = await waiting();
    await act(id, "approve");
    assert.deepEqual([await find("new"), await find("waiting")], [[], [id]]);
    assert.equal(await waiting(), before_ - 1);
  });
  it("approving tells the customer where to send it", async () => {
    const { order, id } = await approved();
    const { returns: [mine] } = (await api.get("/api/order", { as: order.shopper })).data[0];
    assert.deepEqual([mine.status, mine.sendTo], ["APPROVED", "Test Store, 1 Market Road, Pune"]);
    assert.equal((await act(id, "approve")).status, 409, "answered already");
  });
  it("rejecting needs a reason", async () => {
    const { order, id } = await requested();
    assert.equal((await act(id, "reject")).status, 400);
    assert.equal((await act(id, "reject", { note: "Worn" })).data.status, "REJECTED");
    assert.equal((await api.get("/api/order", { as: order.shopper })).data[0].returns[0].storeNote, "Worn");
    assert.equal((await act(id, "refund", { amount: 1, method: "CASH" })).status, 409);
  });
  it("receiving puts back in stock only what can be sold again", async () => {
    const lamp = await make.product({ qty: 10 });
    const { id } = await approved({ lines: [[lamp, 3]] }, { qty: 3 });
    const { items: [line] } = await prisma.returnRequest.findUnique({ where: { id }, include: { items: true } });
    for (const qty of [4, -1, 1.5]) assert.equal((await act(id, "receive", { restock: { [line.id]: qty } })).status, 400, String(qty));
    assert.equal(await make.stockOf(lamp), 7);
    const replies = await Promise.all([1, 2].map(() => act(id, "receive", { restock: { [line.id]: 2 } })));
    assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409]);
    assert.equal(await make.stockOf(lamp), 9);
    assert.equal((await act(id, "reject", { note: "No" })).status, 409, "the items are back in stock");
  });
  it("suggests the price paid, plus delivery only when the store was at fault", async () => {
    const lines = [[await make.product({ price: 1000 }), 2]];
    const coupon = await make.coupon({ discountValue: 200 });
    const mind = await requested({ lines, couponCode: coupon.code });
    const get = async ({ order }) => (await api.get(`/api/admin/returns?orderId=${order.id}`, { as: staff })).data.returns[0].suggested;
    assert.deepEqual(await get(mind), { items: 900, delivery: 0, total: 900 });
    const damaged = await requested({ lines: [[await make.product({ price: 1000 }), 2]] }, { reason: "DAMAGED", photos: 1 });
    assert.deepEqual(await get(damaged), { items: 1000, delivery: 100, total: 1100 });
  });
  it("records a refund once, and never more than was paid", async () => {
    const { order, id } = await approved({ lines: [[await make.product({ price: 900 }), 1]] }, { upiId: "asha@okbank" });
    for (const body of [{ amount: 1001, method: "UPI" }, { amount: 0, method: "UPI" }, { amount: 9.5, method: "UPI" }, { amount: 900, method: "GOLD" }, { amount: 900 }, { amount: 900, method: "RAZORPAY" }]) {
      assert.equal((await act(id, "refund", body)).status, 400, JSON.stringify(body));
    }
    const pay = () => act(id, "refund", { amount: 900, method: "UPI", reference: "UTR123" });
    const replies = await Promise.all([pay(), pay()]);
    assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409]);
    const saved = await make.loadOrder({ id: order.id });
    assert.deepEqual([saved.payment.refundedAmount, saved.payment.paymentStatus], [900, "SUCCESS"], "delivery wasn't refunded");
    const row = await prisma.returnRequest.findUnique({ where: { id } });
    assert.deepEqual([row.status, row.refundAmount, row.upiId], ["REFUNDED", 900, null]);
    assert.equal((await ask(order)).status, 400, "nothing left to return");
  });
  it("marks the payment as refunded when everything was given back", async () => {
    const { order, id } = await approved();
    await act(id, "refund", { amount: order.grandTotal, method: "CASH" });
    assert.equal((await make.loadOrder({ id: order.id })).payment.paymentStatus, "REFUNDED");
  });
  it("answers 404 for a return that doesn't exist", async () => {
    assert.equal((await act(999999, "approve")).status, 404);
    assert.equal((await act(999999, "reject", { note: "x" })).status, 404);
  });
});

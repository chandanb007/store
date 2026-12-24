/* Invoices, GST and order emails. These print real PDFs, so they're slower. */
const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");
const { mails, readMail } = require("../helpers/outbox");

const SELLER = { name: "Test Store", address: "1 Market Road\nPune 411001", state: "Maharashtra", email: "shop@example.com", phone: "9876543210", invoiceNote: "", signatory: "", gstRegistered: true, gstin: "27AAPFU0939F1ZV", defaultRate: 18 };
const isPdf = (reply) => reply.headers.get("content-type") === "application/pdf" && reply.bytes.subarray(0, 5).toString() === "%PDF-";

let api;
let prisma;
let make;
let staff;
let owner;
before(async () => {
  ({ api, prisma, make } = await startStore({ emails: true }));
  staff = await make.staff("orders");
  owner = await make.owner();
});
const invoice = (order, as = order.shopper) => api.get(`/api/order/${order.id}/invoice`, { as });

describe("without GST", () => {
  it("confirms an order by email, with the invoice attached", async () => {
    const order = await make.order();
    const { html, eml } = await readMail("orderPlaced", order.shopper.email, 30000);
    assert.match(html, new RegExp(order.orderNumber));
    assert.match(eml, /filename="?Invoice-INV\d+\.pdf/);
  });
  it("gives a PDF with the same number each time, to its customer and the orders team", async () => {
    const order = await make.order();
    const first = await invoice(order);
    assert.equal(first.status, 200);
    assert.ok(isPdf(first));
    const name = `INV${String(order.id).padStart(8, "0")}`;
    assert.match(first.headers.get("content-disposition"), new RegExp(`${name}\\.pdf`));
    assert.match((await invoice(order, staff)).headers.get("content-disposition"), new RegExp(name));
    assert.equal((await invoice(order, await make.customer())).status, 404);
    assert.equal((await invoice(order, await make.staff("products"))).status, 404);
  });
  it("has none for a cancelled order, and emails that it was cancelled", async () => {
    const order = await make.order();
    await api.patch(`/api/order/${order.id}/status`, { as: order.shopper });
    assert.equal((await invoice(order)).status, 400);
    await readMail("CANCELLED_BY_CUSTOMER", order.shopper.email, 30000);
    assert.equal(mails("CANCELLED_BY_STORE", order.shopper.email).length, 0);
  });
});

describe("with GST", () => {
  before(async () => {
    const reply = await api.put("/api/admin/business/details", { as: owner, body: SELLER });
    assert.equal(reply.status, 200, reply.message);
  });
  it("records each item's rate and HSN: its own, its category's, or the usual one", async () => {
    const group = await make.category({ gstRate: 5, hsnCode: "6302" });
    const lines = [
      [await make.product({ categoryId: group.id, gstRate: 12, hsnCode: "9405" }), 1],
      [await make.product({ categoryId: group.id }), 1],
      [await make.product(), 1],
    ];
    const order = await make.order({ lines });
    assert.deepEqual(order.items.map((i) => [i.gstRate, i.hsnCode]).sort(), [[12, "9405"], [18, null], [5, "6302"]].sort());
    assert.deepEqual([order.sellerGstin, order.sellerState], [SELLER.gstin, "Maharashtra"]);
    assert.equal((await api.get("/api/checkout", { as: order.shopper })).data.pricesIncludeGst, true);
  });
  it("needs a state it knows in the address", async () => {
    const shopper = await make.customer();
    await make.fillCart(shopper, [[await make.product(), 1]]);
    const { id } = await make.address(shopper, { state: "Atlantis" });
    const reply = await api.post("/api/checkout", { as: shopper, body: { addressId: id, paymentMethod: "COD" } });
    assert.equal(reply.status, 400);
    assert.match(reply.message, /state/);
  });
  it("numbers invoices one after another when orders ship, not before", async () => {
    const [a, b, c] = [await make.order(), await make.order(), await make.order()];
    assert.match((await invoice(a)).message, /ready when the order ships/);
    const ship = (order) => api.patch(`/api/admin/orders/${order.id}`, { as: staff, body: { status: "SHIPPED" } });
    const shipped = await Promise.all([ship(c), ship(a), ship(b)]);
    assert.deepEqual(shipped.map((r) => r.status), [200, 200, 200]);
    const numbers = (await prisma.order.findMany({ where: { id: { in: [a.id, b.id, c.id] } } })).map((o) => o.invoiceNumber).sort();
    assert.match(numbers[0], /^G\d{4}-\d{6}$/);
    const [first, second, third] = numbers.map((n) => Number(n.split("-")[1]));
    assert.deepEqual([second, third], [first + 1, first + 2], "no gaps and no doubles");
    assert.ok(isPdf(await invoice(a)));
  });
  it("gives a refunded return a credit note", async () => {
    const order = await make.order({ lines: [[await make.product({ price: 1180 }), 1]], status: "DELIVERED" });
    const form = new FormData();
    form.set("data", JSON.stringify({ items: [{ orderItemId: order.items[0].id, qty: 1 }], reason: "CHANGED_MIND" }));
    const { data } = await api.post(`/api/returns/order/${order.id}`, { as: order.shopper, form });
    const step = (name, body) => api.post(`/api/admin/returns/${data.id}/${name}`, { as: staff, body });
    assert.equal((await api.get(`/api/returns/${data.id}/credit-note`, { as: order.shopper })).status, 404, "not refunded yet");
    assert.equal((await step("approve", {})).status, 200);
    const refunded = await step("refund", { amount: 1180, method: "UPI" });
    assert.match(refunded.data.creditNoteNumber, /^C\d{4}-000001$/);
    const note = await api.get(`/api/returns/${data.id}/credit-note`, { as: order.shopper });
    assert.ok(isPdf(note));
    assert.equal((await api.get(`/api/returns/${data.id}/credit-note`, { as: await make.customer() })).status, 404);
  });
});

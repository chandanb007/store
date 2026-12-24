require("../helpers/env");
const { describe, it, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { cleanUp } = require("../helpers/env");
const { itemAmounts, splitRefund, returnNumber } = require("../../src/helpers/returnHelper");
const { areasOf, can, writeAreas, AREA_KEYS } = require("../../src/helpers/permissions");
const { pageNumber, pageSizeNumber, filterNumber, MAX_INT } = require("../../src/helpers/queryNumbers");
const { issueInvoice, creditNoteNumber } = require("../../src/helpers/invoiceNumbers");
const { trackingCode, isTrackingCode } = require("../../src/helpers/trackingLink");
const { passwordStamp } = require("../../src/helpers/passwordStamp");
const { signedWith } = require("../../src/services/payments/razorpay");

after(cleanUp);
const sum = (list) => list.reduce((a, b) => a + b, 0);

describe("refund amounts", () => {
  // ₹1000 of items (a: 2 x 300, b: 400) with ₹100 off and ₹100 delivery.
  const order = { items: [{ id: 1, qty: 2, totalPrice: 600 }, { id: 2, qty: 1, totalPrice: 400 }], shippingCharge: 100, grandTotal: 1000 };
  it("gives back what was paid, after the order's discount", () => {
    assert.deepEqual(itemAmounts(order, [{ orderItemId: 1, qty: 1 }]), [27000]);
    assert.deepEqual(itemAmounts(order, [{ orderItemId: 1, qty: 2 }, { orderItemId: 2, qty: 1 }]), [54000, 36000]);
    assert.deepEqual(itemAmounts(order, [{ orderItemId: 99, qty: 1 }]), [0]);
  });
  it("splits a refund over items first, then delivery", () => {
    const items = [{ orderItemId: 1, qty: 2 }, { orderItemId: 2, qty: 1 }];
    assert.deepEqual(splitRefund(order, { items, refundAmount: 1000 }), { items: [54000, 36000], delivery: 10000 });
    assert.deepEqual(splitRefund(order, { items, refundAmount: 450 }), { items: [27000, 18000], delivery: 0 });
  });
  it("always accounts for every paisa", () => {
    const items = [{ orderItemId: 1, qty: 1 }, { orderItemId: 2, qty: 1 }];
    for (const refundAmount of [1, 333, 630, 730, 1000]) {
      const parts = splitRefund(order, { items, refundAmount });
      assert.equal(sum(parts.items) + parts.delivery, refundAmount * 100);
    }
  });
  it("numbers returns", () => assert.equal(returnNumber(42), "RET00000042"));
});

describe("permissions", () => {
  it("gives the owner everything and customers nothing", () => {
    assert.deepEqual(areasOf({ role: "ADMIN" }), AREA_KEYS);
    assert.deepEqual(areasOf({ role: "CUSTOMER", permissions: "orders" }), []);
    assert.deepEqual(areasOf(null), []);
  });
  it("gives staff only known areas they were given", () => {
    assert.deepEqual(areasOf({ role: "STAFF", permissions: "orders,secrets,products" }), ["orders", "products"]);
    assert.equal(can({ role: "STAFF", areas: ["orders"] }, "orders"), true);
    assert.equal(can({ role: "STAFF", areas: ["orders"] }, "coupons"), false);
    assert.equal(can({ role: "CUSTOMER", areas: ["orders"] }, "orders"), false);
    assert.equal(can(undefined, "orders"), false);
  });
  it("saves only known areas", () => assert.equal(writeAreas(["products", "everything", "orders"]), "orders,products"));
});

describe("numbers from the address bar", () => {
  it("stay within what the database accepts", () => {
    for (const bad of ["abc", "-3", "0", undefined, "NaN"]) assert.equal(pageNumber(bad), 1);
    assert.equal(pageNumber("2.9"), 2);
    assert.equal(pageNumber("1e30"), 1000000);
    assert.equal(pageSizeNumber("100000", 10), 100);
    assert.equal(pageSizeNumber("", 10), 10);
    assert.equal(filterNumber("1e30"), MAX_INT);
    assert.equal(filterNumber("  "), null);
    assert.equal(filterNumber("abc"), null);
    assert.equal(filterNumber("0"), 0);
  });
});

describe("invoice and credit note numbers", () => {
  const tx = (last) => {
    const saved = {};
    return {
      saved,
      order: { updateMany: async () => ({ count: 1 }), findFirst: async () => last && { invoiceNumber: last }, update: async ({ data }) => Object.assign(saved, data) },
      returnRequest: { findFirst: async () => last && { creditNoteNumber: last } },
    };
  };
  const issue = async (order, last, when) => {
    const db = tx(last);
    await issueInvoice(db, order, new Date(when));
    return db.saved.invoiceNumber;
  };
  const gst = { id: 7, sellerGstin: "27AAPFU0939F1ZV" };
  it("follow each other within a financial year", async () => {
    assert.equal(await issue(gst, null, "2026-06-01T10:00:00Z"), "G2627-000001");
    assert.equal(await issue(gst, "G2627-000009", "2026-06-01T10:00:00Z"), "G2627-000010");
    assert.equal(await creditNoteNumber(tx("C2627-000041"), new Date("2026-06-01T10:00:00Z")), "C2627-000042");
  });
  it("change year on 1 April in India, not in London", async () => {
    assert.equal(await issue(gst, null, "2027-03-31T18:29:00Z"), "G2627-000001");
    assert.equal(await issue(gst, null, "2027-03-31T18:31:00Z"), "G2728-000001");
  });
  it("use the order's number without GST", async () => assert.equal(await issue({ id: 7 }, null, "2026-06-01"), "INV00000007"));
});

describe("codes and signatures", () => {
  it("a tracking code only opens its own order", () => {
    assert.equal(isTrackingCode("ORD1", trackingCode("ORD1")), true);
    assert.equal(isTrackingCode("ORD2", trackingCode("ORD1")), false);
    assert.equal(isTrackingCode("ORD1", ""), false);
    assert.equal(isTrackingCode("ORD1", undefined), false);
  });
  it("a new password changes the stamp", () => {
    assert.equal(passwordStamp("a"), passwordStamp("a"));
    assert.notEqual(passwordStamp("a"), passwordStamp("b"));
  });
  it("only accepts Razorpay's own signature", () => {
    const good = crypto.createHmac("sha256", "secret").update("order|payment").digest("hex");
    assert.equal(signedWith("secret", "order|payment", good), true);
    assert.equal(signedWith("secret", "order|other", good), false);
    assert.equal(signedWith("other", "order|payment", good), false);
    for (const bad of [undefined, "", "abc", good.slice(2), 5, {}]) assert.equal(signedWith("secret", "order|payment", bad), false);
  });
});

describe("photo addresses", () => {
  const { buildMediaUrl } = require("../../src/helpers/urlHelper");
  it("work with or without a slash at the end of APP_URL", () => {
    const before = process.env.APP_URL;
    for (const url of ["http://shop.test", "http://shop.test/"]) {
      process.env.APP_URL = url;
      assert.equal(buildMediaUrl("uploads\\products\\a.png"), "http://shop.test/uploads/products/a.png");
    }
    if (before === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = before;
    assert.equal(buildMediaUrl(null), null);
  });
});

describe("phone numbers", () => {
  const { normalizePhone } = require("../../src/services/notifications/phone");
  it("are written in one way", () => {
    for (const text of ["9876543210", "98765 43210", "09876543210", "919876543210", "+91 98765-43210"]) assert.equal(normalizePhone(text), "+919876543210", text);
    assert.equal(normalizePhone("+1 (415) 555-0100"), "+14155550100");
  });
  it("that can't get an SMS are refused", () => {
    for (const text of [null, undefined, "", "12345", "1234567890", "98765432101", "+91 12345 67890", "+0123456789", "9876543210x"]) assert.equal(normalizePhone(text), null, String(text));
  });
});

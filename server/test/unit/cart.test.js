const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { calculateCartSummary, couponIssue } = require("../../src/helpers/cartHelper");

const DAY = 86400000;
const NOW = new Date("2026-06-15T12:00:00Z");
const coupon = (values = {}) => ({
  code: "SAVE", name: "Save", description: null, discountType: "FIXED", discountValue: 100, minimumAmount: null, maximumDiscount: null,
  usageLimit: null, usedCount: 0, isEnabled: true, startDate: new Date(Date.now() - DAY), endDate: new Date(Date.now() + DAY), ...values,
});
const line = ({ price = 1000, discountedPrice = null, qty = 1, stock = 10, variant = {}, product = {} } = {}) => ({
  id: 1, qty,
  variant: { id: 1, sku: "SKU", price, discountedPrice, qty: stock, isEnabled: true, deletedAt: null, productMedia: [], product: { id: 1, title: "Lamp", isEnabled: true, deletedAt: null, category: { name: "Lamps" }, ...product }, ...variant },
});
const total = async (items, withCoupon = null) => {
  const cart = await calculateCartSummary({ cart: { findUnique: async () => ({ id: 1, userId: 1, items, coupon: withCoupon }) } }, 1);
  return { ...cart.summary, items: cart.items };
};

describe("cart totals", () => {
  it("adds up items and the ₹100 delivery charge", async () => {
    const t = await total([line({ price: 500, qty: 2 }), line({ price: 250 })]);
    assert.equal(t.subTotal, 1250);
    assert.equal(t.shipping, 100);
    assert.equal(t.grandTotal, 1350);
    assert.equal(t.itemCount, 3);
    assert.equal(t.hasIssues, false);
  });
  it("uses the sale price, even when it is 0", async () => {
    assert.equal((await total([line({ price: 500, discountedPrice: 300 })])).subTotal, 300);
    assert.equal((await total([line({ price: 500, discountedPrice: 0 })])).subTotal, 0);
  });
  it("charges nothing for an empty cart", async () => {
    const t = await total([]);
    assert.deepEqual([t.subTotal, t.shipping, t.grandTotal], [0, 0, 0]);
  });
  it("never lets a bad quantity lower the total", async () => {
    const t = await total([line({ price: 500 }), line({ price: 400, qty: -1 })]);
    assert.equal(t.subTotal, 500);
    assert.equal(t.items[1].issue, "Invalid quantity");
  });
  it("says why an item can't be ordered", async () => {
    const issue = async (values) => (await total([line(values)])).items[0].issue;
    assert.equal(await issue({ stock: 0 }), "Out of stock");
    assert.equal(await issue({ stock: 2, qty: 3 }), "Only 2 left");
    assert.equal(await issue({ variant: { isEnabled: false } }), "No longer available");
    assert.equal(await issue({ product: { deletedAt: new Date() } }), "No longer available");
    assert.equal(await issue({ stock: 3, qty: 3 }), null);
  });
});

describe("coupons in the cart", () => {
  const cart = [line({ price: 999 })];
  it("takes off a fixed amount, but never more than the items cost", async () => {
    assert.equal((await total(cart, coupon())).grandTotal, 999 - 100 + 100);
    const big = await total(cart, coupon({ discountValue: 5000 }));
    assert.equal(big.discount, 999);
    assert.equal(big.grandTotal, 100);
  });
  it("takes off a percentage in whole rupees, up to its maximum", async () => {
    assert.equal((await total(cart, coupon({ discountType: "PERCENTAGE", discountValue: 15 }))).discount, 150);
    assert.equal((await total(cart, coupon({ discountType: "PERCENTAGE", discountValue: 50, maximumDiscount: 200 }))).discount, 200);
  });
  it("removes only the delivery charge for free shipping", async () => {
    const t = await total(cart, coupon({ discountType: "FREE_SHIPPING", discountValue: 0 }));
    assert.deepEqual([t.shipping, t.discount, t.totalSavings, t.grandTotal], [0, 0, 100, 999]);
  });
  it("takes nothing off when it doesn't apply, and says why", async () => {
    const t = await total(cart, coupon({ minimumAmount: 1500 }));
    assert.equal(t.discount, 0);
    assert.equal(t.hasIssues, true);
    assert.match(t.coupon.issue, /Add ₹501 more/);
  });
  it("knows when a coupon can't be used", () => {
    const at = (values) => couponIssue(coupon({ startDate: new Date("2026-06-01"), endDate: new Date("2026-06-30"), ...values }), 1000, NOW);
    assert.equal(at({}), null);
    assert.match(at({ isEnabled: false }), /switched off/);
    assert.match(at({ startDate: new Date("2026-06-16") }), /isn't active yet/);
    assert.match(at({ endDate: new Date("2026-06-14") }), /expired/);
    assert.match(at({ usageLimit: 5, usedCount: 5 }), /fully used/);
    assert.equal(at({ usageLimit: 5, usedCount: 4 }), null);
    assert.equal(at({ minimumAmount: 1000 }), null, "exactly the minimum");
  });
});

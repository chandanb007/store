const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const gst = require("../../src/helpers/gst");

const sum = (list) => list.reduce((a, b) => a + b, 0);

describe("GST", () => {
  it("finds states however they are written", () => {
    assert.equal(gst.findState("maharashtra").code, "27");
    assert.equal(gst.findState("Jammu & Kashmir").code, "01");
    assert.equal(gst.findState("Orissa").name, "Odisha");
    assert.equal(gst.findState("New Delhi").code, "07");
    assert.equal(gst.findState("California"), null);
    assert.equal(gst.findState(null), null);
  });

  it("has every state once, with its own code", () => {
    assert.equal(gst.STATES.length, 36);
    assert.equal(new Set(gst.STATES.map((s) => s.code)).size, 36);
  });

  it("checks a GSTIN's shape and its last character", () => {
    assert.equal(gst.isValidGstin("27AAPFU0939F1ZV"), true);
    assert.equal(gst.isValidGstin("27AAPFU0939F1ZW"), false, "wrong last character");
    assert.equal(gst.isValidGstin("27AAPFU0993F1ZV"), false, "two digits swapped");
    assert.equal(gst.isValidGstin("27aapfu0939f1zv"), false);
    assert.equal(gst.isValidGstin(""), false);
  });

  it("splits tax in two halves within a state, and not between states", () => {
    assert.deepEqual(gst.taxInside(11800, 18, true), { taxable: 10000, cgst: 900, sgst: 900, igst: 0 });
    assert.deepEqual(gst.taxInside(11800, 18, false), { taxable: 10000, cgst: 0, sgst: 0, igst: 1800 });
    assert.deepEqual(gst.taxInside(5000, 0, true), { taxable: 5000, cgst: 0, sgst: 0, igst: 0 });
  });

  it("always adds back up to the price, for every rate", () => {
    for (const rate of gst.RATES) {
      for (const amount of [1, 99, 100, 33333, 99900, 1234567]) {
        for (const same of [true, false]) {
          const t = gst.taxInside(amount, rate, same);
          assert.equal(t.taxable + t.cgst + t.sgst + t.igst, amount, `${amount} at ${rate}%`);
        }
      }
    }
  });

  it("shares an amount without losing or adding a paisa", () => {
    assert.deepEqual(gst.share(100, [1, 1, 1]), [34, 33, 33]);
    assert.deepEqual(gst.share(10, [0, 5]), [0, 10]);
    assert.deepEqual(gst.share(0, [1, 2]), [0, 0]);
    assert.deepEqual(gst.share(10, [0, 0]), [0, 0]);
    for (const total of [1, 7, 101, 9999]) assert.equal(sum(gst.share(total, [3, 7, 11, 13])), total);
  });

  it("spreads an order's discount over its items", () => {
    const order = { items: [{ totalPrice: 300 }, { totalPrice: 100 }], shippingCharge: 100, grandTotal: 460 }; // 40 off
    assert.deepEqual(gst.netAmounts(order).map((line) => line.net), [27000, 9000]);
  });

  it("works out the lines and totals of an invoice", () => {
    const order = { sellerState: "Maharashtra", state: "Maharashtra", items: [] };
    const within = gst.taxLines(order, [{ amount: 11800, rate: 18 }, { amount: 10500, rate: 5 }]);
    assert.equal(within.sameState, true);
    assert.deepEqual(within.totals, { amount: 22300, taxable: 20000, cgst: 1150, sgst: 1150, igst: 0 });
    const between = gst.taxLines({ ...order, state: "Chandigarh" }, [{ amount: 11800, rate: 18 }]);
    assert.equal(between.halfName, "UTGST");
    assert.equal(between.totals.igst, 1800);
    assert.equal(between.placeOfSupply, "Chandigarh (04)");
  });

  it("taxes delivery like the most valuable item", () => {
    const items = [{ totalPrice: 100, gstRate: 5, hsnCode: "1111" }, { totalPrice: 900, gstRate: 18, hsnCode: "2222" }];
    assert.deepEqual(gst.deliveryTax({ items }), { rate: 18, hsnCode: "2222" });
    assert.deepEqual(gst.deliveryTax({ items: [] }), { rate: 0, hsnCode: null });
  });
});

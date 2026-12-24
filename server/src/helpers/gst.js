/*
 * GST. Prices in the store include it, so the tax is worked out from inside
 * the price: at 18%, ₹118 is ₹100 plus ₹18. Amounts here are in paise.
 */
const RATES = [0, 0.25, 1.5, 3, 5, 12, 18, 28, 40];

// Name as in the address form, state code, and whether its half of the tax is called UTGST.
const STATES = [
  ["Andaman and Nicobar Islands", "35", true], ["Andhra Pradesh", "37"], ["Arunachal Pradesh", "12"], ["Assam", "18"], ["Bihar", "10"],
  ["Chandigarh", "04", true], ["Chhattisgarh", "22"], ["Dadra and Nagar Haveli and Daman and Diu", "26", true], ["Delhi", "07"], ["Goa", "30"],
  ["Gujarat", "24"], ["Haryana", "06"], ["Himachal Pradesh", "02"], ["Jammu and Kashmir", "01"], ["Jharkhand", "20"], ["Karnataka", "29"],
  ["Kerala", "32"], ["Ladakh", "38", true], ["Lakshadweep", "31", true], ["Madhya Pradesh", "23"], ["Maharashtra", "27"], ["Manipur", "14"],
  ["Meghalaya", "17"], ["Mizoram", "15"], ["Nagaland", "13"], ["Odisha", "21"], ["Puducherry", "34"], ["Punjab", "03"], ["Rajasthan", "08"],
  ["Sikkim", "11"], ["Tamil Nadu", "33"], ["Telangana", "36"], ["Tripura", "16"], ["Uttar Pradesh", "09"], ["Uttarakhand", "05"], ["West Bengal", "19"],
].map(([name, code, union]) => ({ name, code, union: Boolean(union) }));
const plain = (text) => String(text ?? "").toLowerCase().replace(/&/g, "and").replace(/[^a-z]/g, "");
const ALIASES = { orissa: "Odisha", pondicherry: "Puducherry", newdelhi: "Delhi", nctofdelhi: "Delhi", uttaranchal: "Uttarakhand" };
/** { name, code, union } or null when it isn't an Indian state. */
const findState = (text) => STATES.find((s) => plain(s.name) === plain(ALIASES[plain(text)] ?? text)) ?? null;

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** Checks the shape and the last character, which is worked out from the others. */
const isValidGstin = (gstin) => {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) return false;
  const total = [...gstin.slice(0, 14)].reduce((sum, char, i) => {
    const value = ALPHABET.indexOf(char) * (i % 2 ? 2 : 1);
    return sum + Math.floor(value / 36) + (value % 36);
  }, 0);
  return ALPHABET[(36 - (total % 36)) % 36] === gstin[14];
};

/** Splits a whole amount by weight, so that the parts add up exactly. */
const share = (total, weights) => {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum || !total) return weights.map(() => 0);
  const exact = weights.map((w) => (total * w) / sum);
  const parts = exact.map(Math.floor);
  const left = total - parts.reduce((a, b) => a + b, 0);
  exact.map((value, i) => [value - parts[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, left).forEach(([, i]) => { parts[i] += 1; });
  return parts;
};

/** The tax inside an amount. Within one state it is two equal halves. */
const taxInside = (amount, rate, sameState) => {
  const tax = (amount * rate) / (100 + rate);
  const cgst = sameState ? Math.round(tax / 2) : 0;
  const igst = sameState ? 0 : Math.round(tax);
  return { taxable: amount - 2 * cgst - igst, cgst, sgst: cgst, igst };
};

/** What each line of an order costs after its share of the discount, in paise. */
const netAmounts = (order) => {
  const totals = order.items.map((item) => item.totalPrice * 100);
  const sum = totals.reduce((a, b) => a + b, 0);
  // Worked out from what was paid: a few old orders are a rupee off from rounding.
  const discount = Math.min(Math.max(sum + (order.shippingCharge - order.grandTotal) * 100, 0), sum);
  const discounts = share(discount, totals);
  return totals.map((total, i) => ({ total, discount: discounts[i], net: total - discounts[i] }));
};

/** Lines [{ name, amount, rate, hsnCode, ... }] with their tax, and the totals. */
const taxLines = (order, lines) => {
  const seller = findState(order.sellerState);
  const buyer = findState(order.state);
  const sameState = Boolean(seller && buyer && seller.code === buyer.code);
  const taxed = lines.map((line) => ({ ...line, ...taxInside(line.amount, line.rate ?? 0, sameState) }));
  const total = (key) => taxed.reduce((sum, line) => sum + line[key], 0);
  return {
    lines: taxed, sameState, halfName: buyer?.union ? "UTGST" : "SGST", placeOfSupply: buyer ? `${buyer.name} (${buyer.code})` : order.state,
    totals: { amount: total("amount"), taxable: total("taxable"), cgst: total("cgst"), sgst: total("sgst"), igst: total("igst") },
  };
};

/** Delivery is part of the sale of the goods, so it takes the rate of the item with the highest value. */
const deliveryTax = (order) => {
  const main = [...order.items].sort((a, b) => b.totalPrice - a.totalPrice || (b.gstRate ?? 0) - (a.gstRate ?? 0))[0];
  return { rate: main?.gstRate ?? 0, hsnCode: main?.hsnCode ?? null };
};

module.exports = { RATES, STATES, findState, isValidGstin, share, taxInside, netAmounts, taxLines, deliveryTax };

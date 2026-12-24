const { load, fill, raw, escapeHtml } = require("../template");
const { paise, rupees } = require("../money");

const row = (label, value, className = "") => `
          <div class="sum-row ${className}"><div>${escapeHtml(label)}</div><div>${escapeHtml(value)}</div></div>`;

const buildSummary = ({ order, tax, request }) => {
  const rows = [];
  if (tax) {
    rows.push(row("Taxable value", paise(tax.totals.taxable)));
    if (tax.sameState) rows.push(row("CGST", paise(tax.totals.cgst)), row(tax.halfName, paise(tax.totals.sgst)));
    else rows.push(row("IGST", paise(tax.totals.igst)));
  } else if (!request) {
    rows.push(row("Items", rupees(order.subtotal)));
  }
  if (order.discount && !request) {
    const coupon = [order.couponCode, order.couponName].filter(Boolean).join(", ");
    // For GST orders the prices above already have it taken off.
    rows.push(row(`${tax ? "Discount included above" : "Discount"}${coupon ? ` (${coupon})` : ""}`, `${tax ? "" : "- "}${rupees(order.discount)}`, "discount"));
  }
  if (!tax && !request) rows.push(row("Delivery charge", rupees(order.shippingCharge)));
  rows.push(request ? row("Refunded", rupees(request.refundAmount), "grand") : row("Grand total", rupees(order.grandTotal), "grand"));
  return fill(load("invoice/partials/summary.html"), { rows: raw(rows.join("")) });
};

module.exports = { buildSummary };

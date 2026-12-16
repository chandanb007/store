const { load, fill } = require("../template");

const buildSummary = ({ order }) =>
  fill(load("invoice/partials/summary.html"), {
    subTotal: order.subtotal,
    grandTotal: order.grandTotal,
    discount: order.discount,
    couponApplied: order.couponCode ? `(${order.couponCode})` : "",
    couponDescription: order.couponName ? `[${order.couponName}]` : "",
    shippingCharges: order.shippingCharge,
  });

module.exports = { buildSummary };

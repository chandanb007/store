const { netAmounts, taxLines, deliveryTax } = require("../gst");
const { splitRefund } = require("../returnHelper");
const { formatVariantAttributes } = require("../productVariantHelper");

const itemLine = (item, qty) => ({
  name: item.productTitle,
  detail: [`SKU: ${item.variantSku}`, formatVariantAttributes(item.variant?.variantValues ?? [])].filter(Boolean).join(" | "),
  qty, unitPrice: item.unitPrice, hsnCode: item.hsnCode, rate: item.gstRate ?? 0,
});

/*
 * What is printed: { title, lines, tax }. `tax` is null when the store wasn't
 * GST-registered at the time of the order. `request` makes it a credit note
 * for a refunded return.
 */
const describeDocument = (order, request = null) => {
  let lines;
  if (request) {
    const split = splitRefund(order, request);
    lines = request.items.map((returned, i) => ({ ...itemLine(order.items.find((item) => item.id === returned.orderItemId), returned.qty), amount: split.items[i] }));
    if (split.delivery) lines.push({ name: "Delivery charge", qty: 1, ...deliveryTax(order), amount: split.delivery });
  } else {
    const nets = netAmounts(order);
    lines = order.items.map((item, i) => ({ ...itemLine(item, item.qty), discount: nets[i].discount, amount: nets[i].net }));
    if (order.sellerGstin && order.shippingCharge) {
      lines.push({ name: "Delivery charge", qty: 1, unitPrice: order.shippingCharge, discount: 0, ...deliveryTax(order), amount: order.shippingCharge * 100 });
    }
  }
  const tax = order.sellerGstin ? taxLines(order, lines) : null;
  const title = request ? "Credit Note" : !tax ? "Invoice" : lines.some((line) => line.rate > 0) ? "Tax Invoice" : "Bill of Supply";
  return { title, lines: tax?.lines ?? lines, tax, request };
};

module.exports = { describeDocument };

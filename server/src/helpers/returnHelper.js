const { netAmounts, share } = require("./gst.js");

// What returnService (requests) and invoiceService (credit notes) both need.
const returnNumber = (id) => `RET${String(id).padStart(8, "0")}`;

/** What the returned items cost after the order's discount, in paise, one amount per return item. */
const itemAmounts = (order, items) => {
  const nets = netAmounts(order);
  return items.map(({ orderItemId, qty }) => {
    const index = order.items.findIndex((item) => item.id === orderItemId);
    return index < 0 ? 0 : Math.round((nets[index].net * qty) / order.items[index].qty);
  });
};

/** Splits a refund (in rupees) over the returned items, then the delivery charge, in paise. */
const splitRefund = (order, request) => {
  const amounts = itemAmounts(order, request.items);
  const refund = request.refundAmount * 100;
  const forItems = Math.min(refund, amounts.reduce((a, b) => a + b, 0));
  const items = share(forItems, amounts);
  const delivery = Math.min(refund - forItems, order.shippingCharge * 100);
  items[0] += refund - forItems - delivery; // more than the order lines: counted with the first item
  return { items, delivery };
};

module.exports = { returnNumber, itemAmounts, splitRefund };

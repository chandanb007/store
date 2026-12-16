const { load, fill, raw } = require("../template");
const { formatDate } = require("../../dateHelper");

const buildHeader = ({ order, barcode }) =>
  fill(load("invoice/partials/header.html"), {
    invoiceNumber: order.invoiceNumber,
    barCode: raw(`<img src="${barcode}"/>`),
    invoiceDate: formatDate(order.invoiceDate),
    orderDate: formatDate(order.createdAt),
    orderNumber: order.orderNumber,
    customerState: order.state,
    paymentMethod: order.payment?.paymentMethod,
    paymentStatus: order.payment?.paymentStatus,
  });

module.exports = { buildHeader };

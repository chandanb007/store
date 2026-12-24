const { load, fill, raw, escapeHtml } = require("../template");
const { returnNumber } = require("../../returnHelper");

// Dates as they are in India, whatever the server's clock is set to.
const formatDate = (date) => new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const { paymentLabel } = require("../../paymentLabels.js");
const PAYMENTS = { PENDING: "Not paid yet", SUCCESS: "Paid", FAILED: "Failed", REFUNDED: "Refunded" };
const REFUNDS = { UPI: "UPI", BANK: "Bank transfer", CASH: "Cash", OTHER: "Other", RAZORPAY: "Online, the way it was paid" };

const rows = (list) => raw(list.filter(([, value]) => value).map(([label, value]) => `
        <div class="meta-item">
          <span class="meta-label">${escapeHtml(label)}:</span>
          <span class="meta-value">${escapeHtml(value)}</span>
        </div>`).join(""));

const buildHeader = ({ order, title, tax, request }) => {
  const supply = tax && [["Place of supply", tax.placeOfSupply], ["Reverse charge", "No"]];
  const [left, right] = request
    ? [
        [["Credit note number", request.creditNoteNumber], ["Credit note date", formatDate(request.closedAt)], ["For invoice", order.invoiceNumber], ["Invoice date", formatDate(order.invoiceDate)]],
        [["Order number", order.orderNumber], ["Return number", returnNumber(request.id)], ["Refunded by", REFUNDS[request.refundMethod]], ["Place of supply", tax?.placeOfSupply]],
      ]
    : [
        [["Invoice number", order.invoiceNumber], ["Invoice date", formatDate(order.invoiceDate)], ...(supply ?? [])],
        [["Order number", order.orderNumber], ["Order date", formatDate(order.createdAt)], ["Payment method", paymentLabel(order.payment)], ["Payment status", PAYMENTS[order.payment?.paymentStatus]]],
      ];
  return fill(load("invoice/partials/header.html"), { title, left: rows(left), right: rows(right) });
};

module.exports = { buildHeader };

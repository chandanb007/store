const { load, fill, raw, escapeHtml } = require("../template");

const buildCustomer = ({ order, seller, qrCode }) =>
  fill(load("invoice/partials/customer.html"), {
    customerName: order.fullName,
    qrCode: raw(`<img src="${qrCode}" width="96" height="96"/>`),
    customerAddress: [order.addressLine1, order.addressLine2].filter(Boolean).join(", "),
    customerCity: order.city,
    customerState: order.state,
    customerPostalCode: order.postalCode,
    customerCountry: order.country,
    customerEmail: order.user?.email,
    customerPhone: order.phone,
    companyName: seller.name,
    companyAddress: seller.addressLine,
    companyState: order.sellerState ?? seller.state,
    companyGst: raw(order.sellerGstin ? `<div style="margin-top: 4px; color: #000000;"><strong>GSTIN: ${escapeHtml(order.sellerGstin)}</strong></div>` : ""),
    companyEmail: seller.email,
    companyPhone: seller.phone,
  });

module.exports = { buildCustomer };

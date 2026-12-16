const { load, fill, raw } = require("../template");

const buildCustomer = ({ order, qrCode }) =>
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
    companyName: process.env.COMPANY_NAME,
    companyAddressLine1: process.env.COMPANY_ADD_LINE1,
    companyAddressLine2: process.env.COMPANY_ADD_LINE2,
    companyCity: process.env.COMPANY_CITY,
    companyPostalCode: process.env.POSTAL_CODE,
    companyGST: process.env.COMPANY_GST,
    companyEmail: process.env.COMPANY_EMAIL,
    companyPhone: process.env.COMPANY_PHONE,
  });

module.exports = { buildCustomer };

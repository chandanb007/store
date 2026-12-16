const { load, fill } = require("../template");

const buildSignatory = () =>
  fill(load("invoice/partials/signatory.html"), {
    companyName: process.env.COMPANY_NAME,
    companyAuthSign: process.env.COMPANY_AUTH_SIGNATORY,
    companyNoteTerms: process.env.COMPANY_INVOICE_TERMS,
  });

module.exports = { buildSignatory };

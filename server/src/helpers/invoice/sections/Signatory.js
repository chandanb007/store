const { load, fill } = require("../template");

const buildSignatory = ({ seller }) =>
  fill(load("invoice/partials/signatory.html"), {
    companyName: seller.name,
    companyAuthSign: seller.signatory,
    noteTitle: seller.invoiceNote ? "Notes & Terms" : "",
    companyNoteTerms: seller.invoiceNote,
  });

module.exports = { buildSignatory };

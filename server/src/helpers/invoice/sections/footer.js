const { load, fill } = require("../template");

const buildFooter = ({ seller }) => {
  const contact = [seller.phone && `call ${seller.phone}`, seller.email && `write to ${seller.email}`].filter(Boolean).join(" or ");
  return fill(load("invoice/partials/footer.html"), {
    companyAddress: seller.addressLine,
    companyName: seller.name,
    questions: contact ? `Questions? You can ${contact}.` : "",
  });
};

module.exports = { buildFooter };

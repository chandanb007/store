const { load, fill } = require("../template");

const buildFooter = () => {
  const env = process.env;
  return fill(load("invoice/partials/footer.html"), {
    companyAddress: [env.COMPANY_ADD_LINE1, env.COMPANY_ADD_LINE2, env.COMPANY_CITY, env.POSTAL_CODE]
      .filter(Boolean)
      .join(", "),
    companyName: env.COMPANY_NAME,
    companyNameFirstChar: (env.COMPANY_NAME ?? "").charAt(0),
    companyContactLink: env.COMPANY_CONTACT_LINK,
  });
};

module.exports = { buildFooter };

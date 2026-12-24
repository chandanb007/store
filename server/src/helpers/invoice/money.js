/** Paise as rupees: 123456 is ₹1,234.56. Whole amounts have no decimals unless asked for. */
const paise = (amount, decimals = 2) =>
  `₹${(amount / 100).toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: 2 })}`;
const rupees = (amount) => paise(amount * 100, 0);
module.exports = { paise, rupees };

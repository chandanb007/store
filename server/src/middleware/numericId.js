const { MAX_INT } = require("../helpers/queryNumbers");

// router.param("id", numericId): "/orders/abc" is simply not found, instead of
// a database error.
const numericId = (req, res, next, value) => {
  if (/^[1-9]\d{0,9}$/.test(value) && Number(value) <= MAX_INT) return next();
  res.status(404).json({ success: false, message: "The record was not found." });
};

module.exports = numericId;

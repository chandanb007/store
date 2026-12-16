// Numbers from the address bar can be anything ("abc", 1e30, 1.5): these keep
// them inside what the database accepts.
const MAX_INT = 2147483647;

const pageNumber = (value) => Math.min(Math.max(Math.floor(Number(value)) || 1, 1), 1000000);

const pageSizeNumber = (value, defaultSize, max = 100) =>
  Math.min(Math.max(Math.floor(Number(value)) || defaultSize, 1), max);

// A price or id to filter by, or null when nothing usable was given.
const filterNumber = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const number = Number(value);
  if (Number.isNaN(number)) return null;
  return Math.trunc(Math.min(Math.max(number, -MAX_INT), MAX_INT));
};

module.exports = { MAX_INT, pageNumber, pageSizeNumber, filterNumber };

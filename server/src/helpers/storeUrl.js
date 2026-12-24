// The store's public address: STORE_URL, else the first allowed client origin.
const storeUrl = () =>
  (process.env.STORE_URL || (process.env.CLIENT_ORIGIN || "http://localhost:3000").split(",")[0])
    .trim()
    .replace(/\/+$/, "");

module.exports = { storeUrl };

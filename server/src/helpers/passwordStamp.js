const crypto = require("crypto");

// A short fingerprint of the stored password hash, put in each sign-in token.
// When the password changes, the fingerprint changes and old tokens stop working.
const passwordStamp = (hash) =>
  crypto.createHmac("sha256", process.env.JWT_SECRET).update(String(hash)).digest("base64url").slice(0, 16);

module.exports = { passwordStamp };

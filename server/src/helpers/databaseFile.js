const path = require("path");

const SERVER_ROOT = path.join(__dirname, "../..");
/** The database file. A relative path such as file:./prisma/dev.db is read from
 * the server folder, whatever folder the server was started from. */
const databaseFile = (url = "file:./prisma/dev.db") => {
  const file = url.replace(/^file:/, "");
  return path.isAbsolute(file) ? file : path.resolve(SERVER_ROOT, file);
};

module.exports = databaseFile;

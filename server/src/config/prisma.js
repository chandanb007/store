const path = require("path");
require("dotenv").config({ quiet: true });
const { PrismaClient } = require("@prisma/client");
const { PrismaBetterSqlite3 } = require("@prisma/adapter-better-sqlite3");

// The database file. A relative path such as file:./prisma/dev.db is read from
// the server folder, whatever folder the server was started from.
const SERVER_ROOT = path.join(__dirname, "../..");
const databaseFile = (url = "file:./prisma/dev.db") => {
  const file = url.replace(/^file:/, "");
  return path.isAbsolute(file) ? file : path.resolve(SERVER_ROOT, file);
};

// Dates are stored as milliseconds, as Prisma 6 wrote them. Without this,
// Prisma 7 would save new dates as text and date searches would miss them.
const adapter = new PrismaBetterSqlite3(
  { url: databaseFile(process.env.DATABASE_URL) },
  { timestampFormat: "unixepoch-ms" },
);

// Warnings and errors always; every SQL query only when PRISMA_LOG_QUERIES=TRUE
// (printing each query slows every request).
const log = ["warn", "error"];
if (process.env.PRISMA_LOG_QUERIES === "TRUE") log.unshift("query", "info");

const prisma = new PrismaClient({ adapter, log });

module.exports = prisma;

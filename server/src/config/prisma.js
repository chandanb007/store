require("dotenv").config({ quiet: true });
const { PrismaClient } = require("@prisma/client");
const { PrismaBetterSqlite3 } = require("@prisma/adapter-better-sqlite3");

const databaseFile = require("../helpers/databaseFile.js");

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

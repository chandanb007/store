const { PrismaClient } = require("@prisma/client");
require("dotenv").config({ quiet: true });

// Warnings and errors always; every SQL query only when PRISMA_LOG_QUERIES=TRUE
// (printing each query slows every request).
const log = ["warn", "error"];
if (process.env.PRISMA_LOG_QUERIES === "TRUE") log.unshift("query", "info");

const prisma = new PrismaClient({ log });

module.exports = prisma;

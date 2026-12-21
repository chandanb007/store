// Settings for the prisma command line (migrate, generate, db seed).
import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node prisma/seed.js",
  },
  datasource: {
    // Read from the server folder, e.g. file:./prisma/dev.db
    url: env("DATABASE_URL"),
  },
});

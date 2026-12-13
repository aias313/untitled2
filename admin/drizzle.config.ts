import { defineConfig } from "drizzle-kit";

const url = process.env.DATABASE_URL ?? "file:./data/admin.db";

export default url.startsWith("file:")
  ? defineConfig({ schema: "./src/lib/schema.ts", dialect: "sqlite", dbCredentials: { url } })
  : defineConfig({
      schema: "./src/lib/schema.ts",
      dialect: "turso",
      dbCredentials: { url, authToken: process.env.DATABASE_AUTH_TOKEN },
    });

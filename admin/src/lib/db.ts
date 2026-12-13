import { drizzle } from "drizzle-orm/libsql";
import { createClient } from "@libsql/client";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { __db?: ReturnType<typeof make> };

function make() {
  const url = process.env.DATABASE_URL ?? "file:./data/admin.db";
  if (url.startsWith("file:")) mkdirSync(dirname(url.slice(5)), { recursive: true });
  const client = createClient({
    url,
    authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
  });
  return drizzle(client, { schema });
}

export const db = globalForDb.__db ?? make();
if (process.env.NODE_ENV !== "production") globalForDb.__db = db;

export { schema };

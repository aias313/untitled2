import { cookies } from "next/headers";
import { asc, eq, type SQL } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { db, schema } from "./db";

export const SCOPE_COOKIE = "biz";

export async function getBusinesses() {
  return db.select().from(schema.businesses).orderBy(asc(schema.businesses.id));
}

/** The business selected in the top bar, or null for "All businesses". */
export async function getScope() {
  const all = await getBusinesses();
  const raw = (await cookies()).get(SCOPE_COOKIE)?.value;
  const current = raw && raw !== "all" ? all.find((b) => String(b.id) === raw) ?? null : null;
  return { businesses: all, current, byId: new Map(all.map((b) => [b.id, b])) };
}

/** A where-clause limiting a table's business_id column to the current scope (undefined = all). */
export function scoped(column: SQLiteColumn, current: { id: number } | null): SQL | undefined {
  return current ? eq(column, current.id) : undefined;
}

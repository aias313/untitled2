import { and, asc, eq, gte, like, lte } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";

const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function GET(req: Request) {
  const url = new URL(req.url);
  const month = url.searchParams.get("month");
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const { current } = await getScope();
  const rows = await db
    .select({ t: schema.transactions, category: schema.categories.name, business: schema.businesses.name })
    .from(schema.transactions)
    .innerJoin(schema.businesses, eq(schema.businesses.id, schema.transactions.businessId))
    .leftJoin(schema.categories, eq(schema.categories.id, schema.transactions.categoryId))
    .where(and(
      scoped(schema.transactions.businessId, current),
      month && month !== "all" ? like(schema.transactions.date, `${month}%`) : undefined,
      from ? gte(schema.transactions.date, from) : undefined,
      to ? lte(schema.transactions.date, to) : undefined,
    ))
    .orderBy(asc(schema.transactions.date));
  const lines = [["date", "business", "type", "description", "payee", "category", "amount", "tax", "net", "account"].join(",")];
  for (const { t, category, business } of rows) {
    const sign = t.kind === "expense" ? -1 : 1;
    lines.push([t.date, business, t.kind, t.description, t.payee, category ?? "", (sign * t.amountCents) / 100, (sign * t.taxCents) / 100, (sign * (t.amountCents - t.taxCents)) / 100, t.account].map(cell).join(","));
  }
  return new Response(lines.join("\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="transactions-${month ?? from ?? "all"}.csv"` },
  });
}

"use server";

import { createHash } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/lib/db";
import { parseCsv, pick } from "@/lib/csv";
import { num, req, str, toCents } from "@/lib/util";

/** Tax portion of a tax-inclusive gross amount. */
function taxFromGross(gross: number, rate: number) {
  return rate > 0 ? Math.round(gross - gross / (1 + rate / 100)) : 0;
}

export async function addTransaction(fd: FormData) {
  const amount = Math.abs(toCents(fd.get("amount")));
  const rate = num(fd, "taxRate") ?? 0;
  await db.insert(schema.transactions).values({
    businessId: Number(req(fd, "businessId")),
    date: req(fd, "date"),
    kind: req(fd, "kind") as "income" | "expense",
    description: req(fd, "description"),
    payee: str(fd, "payee"),
    amountCents: amount,
    taxCents: fd.get("includesTax") === "on" ? taxFromGross(amount, rate) : 0,
    categoryId: num(fd, "categoryId"),
    account: str(fd, "account"),
    notes: str(fd, "notes"),
  });
  revalidatePath("/transactions");
}

export async function categorize(id: number, fd: FormData) {
  await db.update(schema.transactions).set({ categoryId: num(fd, "categoryId") }).where(eq(schema.transactions.id, id));
  revalidatePath("/transactions");
}

export async function setTax(id: number, fd: FormData) {
  await db.update(schema.transactions).set({ taxCents: Math.abs(toCents(fd.get("tax"))) }).where(eq(schema.transactions.id, id));
  revalidatePath("/transactions");
}

export async function deleteTransaction(id: number) {
  await db.delete(schema.transactions).where(eq(schema.transactions.id, id));
  revalidatePath("/transactions");
}

function parseDate(s: string) {
  const t = s.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (m) {
    // Canadian bank exports are usually MM/DD/YYYY; fall back to DD/MM when the month would be > 12.
    let [, a, b, y] = m;
    if (y.length === 2) y = `20${y}`;
    let month = Number(a), day = Number(b);
    if (month > 12) [month, day] = [day, month];
    return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/**
 * Import a bank or card statement CSV. Needs a date column, a description column, and either one signed
 * amount column (negative = money out) or separate debit / credit (withdrawal / deposit) columns.
 * Rows already imported are skipped. Categories are copied from the last transaction with the same description.
 */
export async function importStatement(fd: FormData) {
  const businessId = Number(req(fd, "businessId"));
  const account = str(fd, "account");
  const flip = fd.get("flip") === "on"; // credit-card exports often show purchases as positive
  const file = fd.get("file") as File | null;
  if (!file || file.size === 0) throw new Error("Choose a CSV file");
  const rows = parseCsv(await file.text());
  const history = await db
    .select({ description: schema.transactions.description, categoryId: schema.transactions.categoryId })
    .from(schema.transactions)
    .where(eq(schema.transactions.businessId, businessId))
    .orderBy(desc(schema.transactions.date));
  const known = new Map<string, number>();
  for (const h of history) {
    const key = h.description.toLowerCase().replace(/[0-9#*]+/g, "").trim();
    if (h.categoryId && !known.has(key)) known.set(key, h.categoryId);
  }
  let added = 0, dup = 0, bad = 0;
  for (const r of rows) {
    const date = parseDate(pick(r, "date", "transaction date", "posted date", "posting date", "date posted"));
    const description = pick(r, "description", "description 1", "details", "memo", "payee", "name", "merchant");
    let signed: number;
    const single = pick(r, "amount", "cad$", "amount (cad)", "transaction amount");
    if (single) signed = toCents(single);
    else {
      const debit = toCents(pick(r, "debit", "withdrawal", "withdrawals", "money out"));
      const credit = toCents(pick(r, "credit", "deposit", "deposits", "money in"));
      signed = credit - Math.abs(debit);
    }
    if (flip) signed = -signed;
    if (!date || !description || !signed) { bad++; continue; }
    const importHash = createHash("sha256").update(`${businessId}|${account}|${date}|${description}|${signed}`).digest("hex");
    const res = await db.insert(schema.transactions).values({
      businessId, date, description, account, importHash,
      kind: signed > 0 ? "income" : "expense",
      amountCents: Math.abs(signed),
      categoryId: known.get(description.toLowerCase().replace(/[0-9#*]+/g, "").trim()) ?? null,
    }).onConflictDoNothing().returning({ id: schema.transactions.id });
    if (res.length) added++; else dup++;
  }
  redirect(`/transactions?imported=${added}&dup=${dup}&bad=${bad}`);
}

export async function bulkCategorize(fd: FormData) {
  const pattern = req(fd, "pattern").toLowerCase();
  const categoryId = Number(req(fd, "categoryId"));
  const rows = await db.select().from(schema.transactions).where(and(eq(schema.transactions.businessId, Number(req(fd, "businessId")))));
  for (const r of rows) {
    if (r.description.toLowerCase().includes(pattern) && !r.categoryId)
      await db.update(schema.transactions).set({ categoryId }).where(eq(schema.transactions.id, r.id));
  }
  revalidatePath("/transactions");
}

import Link from "next/link";
import { and, asc, desc, eq, isNull, like } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";
import { centsToInput, fmtDate, money, today } from "@/lib/util";
import { BizDot, BusinessSelect, Card, Field, PageHeader, Stat, TableCard } from "@/components/ui";
import { AutoSubmitSelect, SubmitButton } from "@/components/client";
import { addTransaction, bulkCategorize, categorize, deleteTransaction, importStatement, setTax } from "./actions";

export default async function TransactionsPage({ searchParams }: {
  searchParams: Promise<{ month?: string; kind?: string; uncategorized?: string; q?: string; imported?: string; dup?: string; bad?: string }>;
}) {
  const sp = await searchParams;
  const month = sp.month ?? today().slice(0, 7);
  const { businesses, current, byId } = await getScope();
  const cats = await db.select().from(schema.categories).orderBy(asc(schema.categories.kind), asc(schema.categories.name));
  const rows = await db
    .select()
    .from(schema.transactions)
    .where(and(
      scoped(schema.transactions.businessId, current),
      month === "all" ? undefined : like(schema.transactions.date, `${month}%`),
      sp.kind ? eq(schema.transactions.kind, sp.kind as "income") : undefined,
      sp.uncategorized ? isNull(schema.transactions.categoryId) : undefined,
      sp.q ? like(schema.transactions.description, `%${sp.q}%`) : undefined,
    ))
    .orderBy(desc(schema.transactions.date), desc(schema.transactions.id))
    .limit(1000);
  const income = rows.filter((r) => r.kind === "income").reduce((s, r) => s + r.amountCents - r.taxCents, 0);
  const expense = rows.filter((r) => r.kind === "expense").reduce((s, r) => s + r.amountCents - r.taxCents, 0);
  const uncategorized = rows.filter((r) => !r.categoryId).length;
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i);
    return d.toISOString().slice(0, 7);
  });

  return (
    <>
      <PageHeader title="Transactions" subtitle="Your books: every dollar in and out, categorised, with sales tax split out." />
      {sp.imported && (
        <div className="card mb-4 border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          Imported {sp.imported} transactions. {sp.dup} already in the books, {sp.bad} rows unreadable.
        </div>
      )}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Income (pre-tax)" value={money(income)} />
        <Stat label="Expenses (pre-tax)" value={money(expense)} />
        <Stat label="Net" value={money(income - expense)} />
        <Stat label="Uncategorised" value={uncategorized} href={`/transactions?month=${month}&uncategorized=1`} />
      </div>
      <form className="mb-3 flex flex-wrap gap-2">
        <select name="month" defaultValue={month} className="input w-36">
          {months.map((m) => <option key={m} value={m}>{m}</option>)}
          <option value="all">All time</option>
        </select>
        <select name="kind" defaultValue={sp.kind ?? ""} className="input w-36">
          <option value="">In &amp; out</option><option value="income">Income</option><option value="expense">Expenses</option>
        </select>
        <input name="q" defaultValue={sp.q} placeholder="Search description" className="input w-56" />
        <label className="flex items-center gap-1 text-sm font-normal"><input type="checkbox" name="uncategorized" value="1" defaultChecked={!!sp.uncategorized} /> Uncategorised only</label>
        <button className="btn-secondary">Filter</button>
        <a href={`/api/export/transactions?month=${month}`} className="btn-secondary ml-auto">Export CSV</a>
      </form>
      <TableCard empty={rows.length === 0 && "No transactions for this filter."}>
        <table className="table">
          <thead><tr><th>Date</th><th>Description</th><th>Category</th><th className="text-right">Tax</th><th className="text-right">Amount</th><th></th></tr></thead>
          <tbody>{rows.map((t) => (
            <tr key={t.id}>
              <td className="w-28 whitespace-nowrap">{fmtDate(t.date)}</td>
              <td>
                <div className="font-medium">{t.description}</div>
                <div className="flex gap-2 text-xs text-muted"><BizDot biz={byId.get(t.businessId)} />{t.account}{t.invoiceId && <Link href={`/invoices/${t.invoiceId}`}>invoice</Link>}</div>
              </td>
              <td className="w-56">
                <form action={categorize.bind(null, t.id)}>
                  <AutoSubmitSelect name="categoryId" defaultValue={String(t.categoryId ?? "")} className={`input py-1 text-xs ${t.categoryId ? "" : "border-amber-300 bg-amber-50"}`}>
                    <option value="">Uncategorised</option>
                    {cats.filter((c) => c.kind === t.kind).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </AutoSubmitSelect>
                </form>
              </td>
              <td className="w-28 text-right">
                <form action={setTax.bind(null, t.id)}>
                  <input name="tax" defaultValue={t.taxCents ? centsToInput(t.taxCents) : ""} placeholder="0.00" className="input w-20 py-1 text-right text-xs" />
                </form>
              </td>
              <td className={`w-28 text-right font-medium ${t.kind === "income" ? "text-emerald-700" : ""}`}>{t.kind === "expense" ? "−" : "+"}{money(t.amountCents)}</td>
              <td className="w-8"><form action={deleteTransaction.bind(null, t.id)}><SubmitButton className="text-muted hover:text-red-700" confirm="Delete this transaction?">×</SubmitButton></form></td>
            </tr>
          ))}</tbody>
        </table>
      </TableCard>
      <p className="mt-2 text-xs text-muted">Tax column: the GST/HST included in the amount. Type a value and press Enter to save it; it counts toward your input tax credits or tax collected.</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Add transaction">
          <form action={addTransaction} className="space-y-3">
            <Field label="Business"><BusinessSelect businesses={businesses} current={current} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type"><select name="kind" className="input"><option value="expense">Expense</option><option value="income">Income</option></select></Field>
              <Field label="Date"><input type="date" name="date" defaultValue={today()} className="input" required /></Field>
            </div>
            <Field label="Description"><input name="description" className="input" required /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Amount (incl. tax)"><input name="amount" className="input" inputMode="decimal" required /></Field>
              <Field label="Tax rate %"><input name="taxRate" defaultValue={current?.defaultTaxRate ?? 13} className="input" inputMode="decimal" /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm font-normal"><input type="checkbox" name="includesTax" defaultChecked /> Amount includes sales tax</label>
            <Field label="Category">
              <select name="categoryId" className="input">
                <option value="">Uncategorised</option>
                {cats.map((c) => <option key={c.id} value={c.id}>{c.kind === "income" ? "In: " : "Out: "}{c.name}</option>)}
              </select>
            </Field>
            <Field label="Account"><input name="account" className="input" placeholder="Bank / card" /></Field>
            <SubmitButton>Add</SubmitButton>
          </form>
        </Card>
        <Card title="Import bank / card statement">
          <form action={importStatement} className="space-y-3">
            <p className="text-xs text-muted">CSV with a date, a description and an amount (or debit/credit) column. Duplicates are skipped, and known merchants get their usual category.</p>
            <Field label="Business"><BusinessSelect businesses={businesses} current={current} /></Field>
            <Field label="Account name"><input name="account" className="input" placeholder="RBC chequing" required /></Field>
            <input type="file" name="file" accept=".csv,text/csv" className="input" required />
            <label className="flex items-center gap-2 text-sm font-normal"><input type="checkbox" name="flip" /> Purchases are positive (credit card export)</label>
            <SubmitButton>Import</SubmitButton>
          </form>
        </Card>
        <Card title="Categorise by keyword">
          <form action={bulkCategorize} className="space-y-3">
            <p className="text-xs text-muted">Every uncategorised transaction whose description contains the keyword gets this category.</p>
            <Field label="Business"><BusinessSelect businesses={businesses} current={current} /></Field>
            <Field label="Description contains"><input name="pattern" className="input" placeholder="ADOBE" required /></Field>
            <Field label="Category">
              <select name="categoryId" className="input" required>
                {cats.map((c) => <option key={c.id} value={c.id}>{c.kind === "income" ? "In: " : "Out: "}{c.name}</option>)}
              </select>
            </Field>
            <SubmitButton>Apply</SubmitButton>
          </form>
        </Card>
      </div>
    </>
  );
}

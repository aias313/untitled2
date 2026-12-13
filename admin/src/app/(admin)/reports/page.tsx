import Link from "next/link";
import { and, eq, gte, lte } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";
import { money, today } from "@/lib/util";
import { Card, PageHeader, Stat } from "@/components/ui";

function period(p: string, year: number) {
  if (p.startsWith("q")) {
    const q = Number(p[1]);
    const start = `${year}-${String((q - 1) * 3 + 1).padStart(2, "0")}-01`;
    const endMonth = q * 3;
    const end = `${year}-${String(endMonth).padStart(2, "0")}-${new Date(year, endMonth, 0).getDate()}`;
    return { start, end, label: `Q${q} ${year}` };
  }
  return { start: `${year}-01-01`, end: `${year}-12-31`, label: String(year) };
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ p?: string; y?: string }> }) {
  const sp = await searchParams;
  const year = Number(sp.y ?? today().slice(0, 4));
  const { start, end, label } = period(sp.p ?? "year", year);
  const { current } = await getScope();
  const [cats, txs, invoices] = await Promise.all([
    db.select().from(schema.categories),
    db.select().from(schema.transactions).where(and(scoped(schema.transactions.businessId, current), gte(schema.transactions.date, start), lte(schema.transactions.date, end))),
    db.select().from(schema.invoices).where(and(scoped(schema.invoices.businessId, current), eq(schema.invoices.status, "sent"))),
  ]);
  const catName = new Map(cats.map((c) => [c.id, c.name]));
  const group = (kind: "income" | "expense") => {
    const m = new Map<string, number>();
    for (const t of txs.filter((t) => t.kind === kind)) {
      const k = t.categoryId ? catName.get(t.categoryId)! : "Uncategorised";
      m.set(k, (m.get(k) ?? 0) + t.amountCents - t.taxCents);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const inc = group("income"), exp = group("expense");
  const totalInc = inc.reduce((s, [, v]) => s + v, 0);
  const totalExp = exp.reduce((s, [, v]) => s + v, 0);
  const taxCollected = txs.filter((t) => t.kind === "income").reduce((s, t) => s + t.taxCents, 0);
  const taxPaid = txs.filter((t) => t.kind === "expense").reduce((s, t) => s + t.taxCents, 0);
  const months = new Map<string, { inc: number; exp: number }>();
  for (const t of txs) {
    const k = t.date.slice(0, 7);
    const m = months.get(k) ?? { inc: 0, exp: 0 };
    if (t.kind === "income") m.inc += t.amountCents - t.taxCents; else m.exp += t.amountCents - t.taxCents;
    months.set(k, m);
  }
  const monthRows = [...months.entries()].sort();
  const peak = Math.max(1, ...monthRows.flatMap(([, m]) => [m.inc, m.exp]));
  const ar = invoices.reduce((s, i) => s + i.totalCents, 0);
  const label2 = current ? current.name : "All businesses";

  return (
    <>
      <PageHeader title="Reports" subtitle={`${label2} · ${label}`} />
      <div className="mb-6 flex flex-wrap gap-2">
        {[year - 1, year, year + 1].map((y) => (
          <Link key={y} href={`/reports?y=${y}&p=${sp.p ?? "year"}`} className={y === year ? "btn btn-sm" : "btn-secondary btn-sm"}>{y}</Link>
        ))}
        <span className="mx-2 border-l border-line" />
        {["year", "q1", "q2", "q3", "q4"].map((p) => (
          <Link key={p} href={`/reports?y=${year}&p=${p}`} className={(sp.p ?? "year") === p ? "btn btn-sm" : "btn-secondary btn-sm"}>{p.toUpperCase()}</Link>
        ))}
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Revenue" value={money(totalInc)} />
        <Stat label="Expenses" value={money(totalExp)} />
        <Stat label="Net profit" value={money(totalInc - totalExp)} hint={totalInc ? `${Math.round(((totalInc - totalExp) / totalInc) * 100)}% margin` : undefined} />
        <Stat label="Receivable now" value={money(ar)} hint={`${invoices.length} unpaid invoices`} href="/invoices?status=sent" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Profit & loss">
          <table className="table">
            <tbody>
              <tr><td colSpan={2} className="!pt-0 text-xs font-semibold uppercase tracking-wide text-muted">Income</td></tr>
              {inc.map(([k, v]) => <tr key={k}><td>{k}</td><td className="text-right">{money(v)}</td></tr>)}
              <tr><td className="font-semibold">Total income</td><td className="text-right font-semibold">{money(totalInc)}</td></tr>
              <tr><td colSpan={2} className="text-xs font-semibold uppercase tracking-wide text-muted">Expenses</td></tr>
              {exp.map(([k, v]) => <tr key={k}><td>{k}</td><td className="text-right">{money(v)}</td></tr>)}
              <tr><td className="font-semibold">Total expenses</td><td className="text-right font-semibold">{money(totalExp)}</td></tr>
              <tr><td className="text-base font-semibold">Net profit</td><td className="text-right text-base font-semibold">{money(totalInc - totalExp)}</td></tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted">Cash basis: income when received, expenses when paid. Amounts exclude sales tax.</p>
        </Card>
        <div className="space-y-6">
          <Card title={`Sales tax (${current?.taxLabel ?? "GST/HST"}) for the period`}>
            <table className="table"><tbody>
              <tr><td>Collected on sales</td><td className="text-right">{money(taxCollected)}</td></tr>
              <tr><td>Paid on expenses (input tax credits)</td><td className="text-right">−{money(taxPaid)}</td></tr>
              <tr><td className="font-semibold">{taxCollected - taxPaid >= 0 ? "Net owing" : "Net refund"}</td><td className="text-right font-semibold">{money(Math.abs(taxCollected - taxPaid))}</td></tr>
            </tbody></table>
            <p className="mt-2 text-xs text-muted">An estimate from the tax amounts recorded on transactions. Check with your accountant before filing.</p>
          </Card>
          <Card title="By month">
            {monthRows.length === 0 ? <p className="text-sm text-muted">No transactions in this period.</p> : (
              <div className="space-y-2">
                {monthRows.map(([m, v]) => (
                  <div key={m} className="grid grid-cols-[64px_1fr] items-center gap-2 text-xs">
                    <span className="text-muted">{m}</span>
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2"><div className="h-2 rounded bg-emerald-500" style={{ width: `${(v.inc / peak) * 100}%` }} /><span>{money(v.inc)}</span></div>
                      <div className="flex items-center gap-2"><div className="h-2 rounded bg-rose-400" style={{ width: `${(v.exp / peak) * 100}%` }} /><span>{money(v.exp)}</span></div>
                    </div>
                  </div>
                ))}
                <div className="flex gap-4 pt-1 text-xs text-muted"><span className="flex items-center gap-1"><span className="h-2 w-2 rounded bg-emerald-500" />Income</span><span className="flex items-center gap-1"><span className="h-2 w-2 rounded bg-rose-400" />Expenses</span></div>
              </div>
            )}
          </Card>
          <Card title="Exports">
            <div className="flex flex-wrap gap-2">
              <a href={`/api/export/transactions?from=${start}&to=${end}`} className="btn-secondary btn-sm">Transactions CSV ({label})</a>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

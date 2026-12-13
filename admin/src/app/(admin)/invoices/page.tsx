import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";
import { fmtDate, money, today } from "@/lib/util";
import { Badge, BizDot, PageHeader, Stat, TableCard } from "@/components/ui";

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const { current, byId } = await getScope();
  const all = await db
    .select({ i: schema.invoices, client: schema.clients.name })
    .from(schema.invoices)
    .leftJoin(schema.clients, eq(schema.clients.id, schema.invoices.clientId))
    .where(scoped(schema.invoices.businessId, current))
    .orderBy(desc(schema.invoices.issueDate), desc(schema.invoices.id));
  const t = today();
  const isOverdue = (i: typeof schema.invoices.$inferSelect) => i.status === "sent" && i.dueDate < t;
  const rows = all.filter(({ i }) => !status || (status === "overdue" ? isOverdue(i) : i.status === status));
  const outstanding = all.filter((r) => r.i.status === "sent");
  const overdue = outstanding.filter((r) => isOverdue(r.i));
  const paidYtd = all.filter((r) => r.i.status === "paid" && (r.i.paidAt ?? "").slice(0, 4) === t.slice(0, 4));

  return (
    <>
      <PageHeader title="Invoices" actions={<Link href="/invoices/new" className="btn">New invoice</Link>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Outstanding" value={money(outstanding.reduce((s, r) => s + r.i.totalCents, 0))} hint={`${outstanding.length} invoices`} href="/invoices?status=sent" />
        <Stat label="Overdue" value={money(overdue.reduce((s, r) => s + r.i.totalCents, 0))} hint={`${overdue.length} invoices`} href="/invoices?status=overdue" />
        <Stat label={`Paid in ${t.slice(0, 4)}`} value={money(paidYtd.reduce((s, r) => s + r.i.totalCents, 0))} href="/invoices?status=paid" />
      </div>
      <div className="mb-3 flex gap-2">
        {["", "draft", "sent", "overdue", "paid", "void"].map((s) => (
          <Link key={s} href={s ? `/invoices?status=${s}` : "/invoices"} className={(status ?? "") === s ? "btn btn-sm" : "btn-secondary btn-sm"}>{s || "all"}</Link>
        ))}
      </div>
      <TableCard empty={rows.length === 0 && "No invoices."}>
        <table className="table">
          <thead><tr><th>Number</th><th>Client</th><th>Business</th><th>Issued</th><th>Due</th><th>Status</th><th className="text-right">Total</th></tr></thead>
          <tbody>{rows.map(({ i, client }) => (
            <tr key={i.id}>
              <td><Link href={`/invoices/${i.id}`}>{i.number}</Link></td>
              <td>{client ?? "—"}</td>
              <td><BizDot biz={byId.get(i.businessId)} /></td>
              <td>{fmtDate(i.issueDate)}</td>
              <td>{fmtDate(i.dueDate)}</td>
              <td><Badge>{isOverdue(i) ? "overdue" : i.status}</Badge></td>
              <td className="text-right">{money(i.totalCents, i.currency)}</td>
            </tr>
          ))}</tbody>
        </table>
      </TableCard>
    </>
  );
}

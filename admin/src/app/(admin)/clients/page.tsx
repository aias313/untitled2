import Link from "next/link";
import { and, desc, eq, like, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";
import { money } from "@/lib/util";
import { Badge, BizDot, BusinessSelect, Card, Field, PageHeader, TableCard } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { createClient } from "./actions";

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const { q, status } = await searchParams;
  const { businesses, current, byId } = await getScope();
  const outstanding = sql<number>`coalesce((select sum(total_cents) from invoices i where i.client_id = ${schema.clients.id} and i.status = 'sent'), 0)`;
  const rows = await db
    .select({ c: schema.clients, outstanding })
    .from(schema.clients)
    .where(and(
      scoped(schema.clients.businessId, current),
      q ? like(schema.clients.name, `%${q}%`) : undefined,
      status ? eq(schema.clients.status, status as "active") : undefined,
    ))
    .orderBy(desc(schema.clients.createdAt));

  return (
    <>
      <PageHeader title="Clients" subtitle="Companies and organisations you work with: customers, prospects, sponsors." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-3">
          <form className="flex gap-2">
            <input name="q" defaultValue={q} placeholder="Search clients" className="input" />
            <select name="status" defaultValue={status ?? ""} className="input w-40">
              <option value="">All statuses</option>
              <option value="lead">Lead</option>
              <option value="active">Active</option>
              <option value="past">Past</option>
            </select>
            <button className="btn-secondary">Filter</button>
          </form>
          <TableCard empty={rows.length === 0 && "No clients yet. Add your first one on the right."}>
            <table className="table">
              <thead><tr><th>Name</th><th>Business</th><th>Status</th><th className="text-right">Outstanding</th></tr></thead>
              <tbody>
                {rows.map(({ c, outstanding }) => (
                  <tr key={c.id}>
                    <td><Link href={`/clients/${c.id}`}>{c.name}</Link><div className="text-xs text-muted">{c.email}</div></td>
                    <td><BizDot biz={byId.get(c.businessId)} /></td>
                    <td><Badge>{c.status}</Badge></td>
                    <td className="text-right">{outstanding ? money(outstanding) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>
        </div>
        <Card title="New client">
          <form action={createClient} className="space-y-3">
            <Field label="Business"><BusinessSelect businesses={businesses} current={current} /></Field>
            <Field label="Name"><input name="name" className="input" required /></Field>
            <Field label="Billing email"><input name="email" type="email" className="input" /></Field>
            <Field label="Status">
              <select name="status" className="input" defaultValue="active">
                <option value="lead">Lead</option><option value="active">Active</option><option value="past">Past</option>
              </select>
            </Field>
            <SubmitButton>Add client</SubmitButton>
          </form>
        </Card>
      </div>
    </>
  );
}

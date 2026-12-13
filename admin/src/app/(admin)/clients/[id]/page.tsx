import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { contactName, fmtDate, money } from "@/lib/util";
import { Badge, Card, Field, PageHeader, TableCard } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { deleteClient, updateClient } from "../actions";

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const [c] = await db.select().from(schema.clients).where(eq(schema.clients.id, id));
  if (!c) notFound();
  const [contacts, projects, invoices, deals] = await Promise.all([
    db.select().from(schema.contacts).where(eq(schema.contacts.clientId, id)),
    db.select().from(schema.projects).where(eq(schema.projects.clientId, id)),
    db.select().from(schema.invoices).where(eq(schema.invoices.clientId, id)).orderBy(desc(schema.invoices.issueDate)),
    db.select().from(schema.deals).where(eq(schema.deals.clientId, id)),
  ]);
  const billed = invoices.filter((i) => i.status === "paid").reduce((s, i) => s + i.totalCents, 0);

  return (
    <>
      <PageHeader
        title={c.name}
        subtitle={<>Lifetime paid {money(billed)} · {invoices.length} invoices</>}
        actions={<Link href={`/invoices/new?client=${c.id}`} className="btn">New invoice</Link>}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <TableCard title="Invoices" empty={invoices.length === 0 && "No invoices."}>
            <table className="table">
              <thead><tr><th>Number</th><th>Issued</th><th>Status</th><th className="text-right">Total</th></tr></thead>
              <tbody>{invoices.map((i) => (
                <tr key={i.id}><td><Link href={`/invoices/${i.id}`}>{i.number}</Link></td><td>{fmtDate(i.issueDate)}</td><td><Badge>{i.status}</Badge></td><td className="text-right">{money(i.totalCents, i.currency)}</td></tr>
              ))}</tbody>
            </table>
          </TableCard>
          <TableCard title="Projects" empty={projects.length === 0 && "No projects."}>
            <table className="table"><tbody>{projects.map((p) => (
              <tr key={p.id}><td><Link href={`/projects/${p.id}`}>{p.name}</Link></td><td><Badge>{p.status}</Badge></td></tr>
            ))}</tbody></table>
          </TableCard>
          <TableCard title="People" actions={<Link href={`/contacts?client=${c.id}`} className="btn-secondary btn-sm">Add contact</Link>} empty={contacts.length === 0 && "No contacts linked."}>
            <table className="table"><tbody>{contacts.map((p) => (
              <tr key={p.id}><td><Link href={`/contacts/${p.id}`}>{contactName(p)}</Link></td><td>{p.title}</td><td>{p.email}</td></tr>
            ))}</tbody></table>
          </TableCard>
          <TableCard title="Deals" empty={deals.length === 0 && "No deals."}>
            <table className="table"><tbody>{deals.map((d) => (
              <tr key={d.id}><td>{d.title}</td><td><Badge>{d.stage}</Badge></td><td className="text-right">{money(d.valueCents)}</td></tr>
            ))}</tbody></table>
          </TableCard>
        </div>
        <div className="space-y-6">
          <Card title="Details">
            <form action={updateClient.bind(null, c.id)} className="space-y-3">
              <Field label="Name"><input name="name" defaultValue={c.name} className="input" required /></Field>
              <Field label="Billing email"><input name="email" type="email" defaultValue={c.email ?? ""} className="input" /></Field>
              <Field label="Phone"><input name="phone" defaultValue={c.phone ?? ""} className="input" /></Field>
              <Field label="Website"><input name="website" defaultValue={c.website ?? ""} className="input" /></Field>
              <Field label="Address"><textarea name="address" defaultValue={c.address ?? ""} className="input" rows={3} /></Field>
              <Field label="Status">
                <select name="status" className="input" defaultValue={c.status}>
                  <option value="lead">Lead</option><option value="active">Active</option><option value="past">Past</option>
                </select>
              </Field>
              <Field label="Notes"><textarea name="notes" defaultValue={c.notes ?? ""} className="input" rows={4} /></Field>
              <SubmitButton>Save</SubmitButton>
            </form>
          </Card>
          <form action={deleteClient.bind(null, c.id)}>
            <SubmitButton className="btn-danger" confirm="Delete this client? Invoices and projects stay but lose the link.">Delete client</SubmitButton>
          </form>
        </div>
      </div>
    </>
  );
}

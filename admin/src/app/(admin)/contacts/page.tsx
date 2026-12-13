import Link from "next/link";
import { and, desc, eq, like, or, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";
import { consentStatus } from "@/lib/campaigns";
import { contactName } from "@/lib/util";
import { Badge, BizDot, BusinessSelect, Card, Field, Options, PageHeader, TableCard } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { createContact, importContacts } from "./actions";
import { ConsentFields } from "./consent-fields";

export default async function ContactsPage({ searchParams }: {
  searchParams: Promise<{ q?: string; tag?: string; client?: string; imported?: string; updated?: string; skipped?: string }>;
}) {
  const sp = await searchParams;
  const { businesses, current, byId } = await getScope();
  const rows = await db
    .select()
    .from(schema.contacts)
    .where(and(
      scoped(schema.contacts.businessId, current),
      sp.q ? or(like(schema.contacts.email, `%${sp.q}%`), like(schema.contacts.firstName, `%${sp.q}%`), like(schema.contacts.lastName, `%${sp.q}%`)) : undefined,
      sp.tag ? like(sql`',' || ${schema.contacts.tags} || ','`, `%,${sp.tag},%`) : undefined,
    ))
    .orderBy(desc(schema.contacts.createdAt))
    .limit(500);
  const [clients, lists] = await Promise.all([
    db.select({ id: schema.clients.id, name: schema.clients.name }).from(schema.clients).where(scoped(schema.clients.businessId, current)),
    db.select({ id: schema.emailLists.id, name: schema.emailLists.name }).from(schema.emailLists).where(scoped(schema.emailLists.businessId, current)),
  ]);

  return (
    <>
      <PageHeader title="Contacts" subtitle="People: clients' staff, members, subscribers. Consent is tracked per person for CASL." />
      {sp.imported && (
        <div className="card mb-4 border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          Import done: {sp.imported} created, {sp.updated} updated, {sp.skipped} skipped (no valid email).
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-3">
          <form className="flex gap-2">
            <input name="q" defaultValue={sp.q} placeholder="Search name or email" className="input" />
            <input name="tag" defaultValue={sp.tag} placeholder="Tag" className="input w-36" />
            <button className="btn-secondary">Filter</button>
          </form>
          <TableCard empty={rows.length === 0 && "No contacts found."}>
            <table className="table">
              <thead><tr><th>Name</th><th>Business</th><th>Tags</th><th>Email consent</th></tr></thead>
              <tbody>
                {rows.map((c) => {
                  const s = consentStatus(c);
                  return (
                    <tr key={c.id}>
                      <td><Link href={`/contacts/${c.id}`}>{contactName(c)}</Link><div className="text-xs text-muted">{c.email}</div></td>
                      <td><BizDot biz={byId.get(c.businessId)} /></td>
                      <td className="text-xs text-muted">{c.tags.split(",").filter(Boolean).map((t) => (
                        <Link key={t} href={`/contacts?tag=${t}`} className="mr-1 !font-normal !text-muted">#{t}</Link>
                      ))}</td>
                      <td><Badge tone={s.ok ? ("warn" in s ? "amber" : "green") : "gray"}>{s.ok ? "can email" : s.reason}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableCard>
        </div>
        <div className="space-y-6">
          <Card title="New contact">
            <form action={createContact} className="space-y-3">
              <Field label="Business"><BusinessSelect businesses={businesses} current={current} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="First name"><input name="firstName" className="input" /></Field>
                <Field label="Last name"><input name="lastName" className="input" /></Field>
              </div>
              <Field label="Email"><input name="email" type="email" className="input" /></Field>
              <Field label="Company">
                <select name="clientId" className="input" defaultValue={sp.client ?? ""}><Options items={clients} empty="None" /></select>
              </Field>
              <Field label="Tags" hint="Comma separated, e.g. member, sponsor"><input name="tags" className="input" /></Field>
              <ConsentFields />
              <Field label="Add to email list"><select name="listId" className="input"><Options items={lists} empty="None" /></select></Field>
              <SubmitButton>Add contact</SubmitButton>
            </form>
          </Card>
          <Card title="Import CSV">
            <form action={importContacts} className="space-y-3">
              <p className="text-xs text-muted">Exports from Brevo, Bonsai, Mailchimp or Google work. Matching emails are updated, not duplicated.</p>
              <Field label="Business"><BusinessSelect businesses={businesses} current={current} /></Field>
              <input type="file" name="file" accept=".csv,text/csv" className="input" required />
              <ConsentFields />
              <Field label="Add tags"><input name="tags" className="input" placeholder="imported-brevo" /></Field>
              <Field label="Add to email list"><select name="listId" className="input"><Options items={lists} empty="None" /></select></Field>
              <SubmitButton>Import</SubmitButton>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}

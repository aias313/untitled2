import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { consentStatus } from "@/lib/campaigns";
import { contactName } from "@/lib/util";
import { Badge, Card, Field, PageHeader, Stat, TableCard } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { addMembers, deleteList, removeMember, updateList } from "../../actions";

export default async function ListPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ added?: string }> }) {
  const id = Number((await params).id);
  const { added } = await searchParams;
  const [l] = await db.select().from(schema.emailLists).where(eq(schema.emailLists.id, id));
  if (!l) notFound();
  const rows = await db.select({ c: schema.contacts }).from(schema.listMembers)
    .innerJoin(schema.contacts, eq(schema.contacts.id, schema.listMembers.contactId))
    .where(eq(schema.listMembers.listId, id)).orderBy(asc(schema.contacts.email));
  const withStatus = rows.map(({ c }) => ({ c, s: consentStatus(c) }));
  const ok = withStatus.filter((r) => r.s.ok).length;

  return (
    <>
      <PageHeader title={l.name} subtitle={l.description} />
      {added && <div className="card mb-4 border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">Added {added} contacts.</div>}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Members" value={rows.length} />
        <Stat label="Can be emailed" value={ok} />
        <Stat label="Excluded at send" value={rows.length - ok} hint="Unsubscribed, no consent or expired consent" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <TableCard empty={rows.length === 0 && "Empty list. Add contacts on the right, or from a contact's page."}>
          <table className="table"><tbody>{withStatus.map(({ c, s }) => (
            <tr key={c.id}>
              <td><Link href={`/contacts/${c.id}`}>{contactName(c)}</Link><div className="text-xs text-muted">{c.email}</div></td>
              <td><Badge tone={s.ok ? "green" : "gray"}>{s.ok ? "ok" : s.reason}</Badge></td>
              <td className="w-8"><form action={removeMember.bind(null, id, c.id)}><button className="text-muted hover:text-red-700" title="Remove">×</button></form></td>
            </tr>
          ))}</tbody></table>
        </TableCard>
        <div className="space-y-6">
          <Card title="Add contacts">
            <form action={addMembers.bind(null, id)} className="space-y-3">
              <Field label="Everyone tagged"><input name="tag" className="input" placeholder="member" /></Field>
              <Field label="Or these emails" hint="Must already be contacts. To add new people, use Contacts → Import."><textarea name="emails" rows={4} className="input" /></Field>
              <SubmitButton>Add</SubmitButton>
            </form>
          </Card>
          <Card title="Settings">
            <form action={updateList.bind(null, id)} className="space-y-3">
              <Field label="Name"><input name="name" defaultValue={l.name} className="input" required /></Field>
              <Field label="Description"><input name="description" defaultValue={l.description ?? ""} className="input" /></Field>
              <SubmitButton className="btn-secondary">Save</SubmitButton>
            </form>
          </Card>
          <form action={deleteList.bind(null, id)}><SubmitButton className="btn-danger" confirm="Delete this list? Contacts are kept.">Delete list</SubmitButton></form>
        </div>
      </div>
    </>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { consentStatus } from "@/lib/campaigns";
import { contactName, fmtDate, fmtDateTime, money } from "@/lib/util";
import { Badge, Card, Field, Options, PageHeader, TableCard } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { addToList, deleteContact, removeFromList, setSubscribed, updateContact } from "../actions";
import { ConsentFields } from "../consent-fields";

export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const [c] = await db.select().from(schema.contacts).where(eq(schema.contacts.id, id));
  if (!c) notFound();
  const [clients, allLists, inLists, sends, memberships, regs] = await Promise.all([
    db.select({ id: schema.clients.id, name: schema.clients.name }).from(schema.clients).where(eq(schema.clients.businessId, c.businessId)),
    db.select({ id: schema.emailLists.id, name: schema.emailLists.name }).from(schema.emailLists).where(eq(schema.emailLists.businessId, c.businessId)),
    db.select({ l: schema.emailLists }).from(schema.listMembers).innerJoin(schema.emailLists, eq(schema.emailLists.id, schema.listMembers.listId)).where(eq(schema.listMembers.contactId, id)),
    db.select({ s: schema.campaignSends, name: schema.campaigns.name }).from(schema.campaignSends).innerJoin(schema.campaigns, eq(schema.campaigns.id, schema.campaignSends.campaignId)).where(eq(schema.campaignSends.contactId, id)),
    db.select().from(schema.memberships).where(eq(schema.memberships.contactId, id)),
    db.select({ r: schema.registrations, e: schema.events }).from(schema.registrations).innerJoin(schema.events, eq(schema.events.id, schema.registrations.eventId)).where(eq(schema.registrations.contactId, id)),
  ]);
  const consent = consentStatus(c);
  const inIds = new Set(inLists.map((x) => x.l.id));

  return (
    <>
      <PageHeader
        title={contactName(c)}
        subtitle={<>{c.email} · <Badge tone={consent.ok ? "green" : "gray"}>{consent.ok ? "can email" : "cannot email"}</Badge> <span className="ml-1">{consent.reason}</span></>}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card title="Email lists">
            <div className="flex flex-wrap gap-2">
              {inLists.length === 0 && <span className="text-sm text-muted">Not on any list.</span>}
              {inLists.map(({ l }) => (
                <form key={l.id} action={removeFromList.bind(null, c.id, l.id)} className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-0.5 text-sm">
                  <Link href={`/email/lists/${l.id}`}>{l.name}</Link>
                  <button className="text-muted hover:text-red-700" title="Remove">×</button>
                </form>
              ))}
            </div>
            <form action={addToList.bind(null, c.id)} className="mt-3 flex gap-2">
              <select name="listId" className="input"><Options items={allLists.filter((l) => !inIds.has(l.id))} empty="Add to list…" /></select>
              <button className="btn-secondary">Add</button>
            </form>
          </Card>
          <TableCard title="Emails received" empty={sends.length === 0 && "No campaign emails yet."}>
            <table className="table"><tbody>{sends.map(({ s, name }) => (
              <tr key={s.id}><td>{name}</td><td><Badge>{s.status}</Badge></td><td>{fmtDateTime(s.sentAt)}</td><td>{s.openedAt ? "Opened" : ""}{s.clickedAt ? " · Clicked" : ""}</td></tr>
            ))}</tbody></table>
          </TableCard>
          {(memberships.length > 0 || regs.length > 0) && (
            <TableCard title="Community">
              <table className="table"><tbody>
                {memberships.map((m) => (
                  <tr key={`m${m.id}`}><td>Membership: {m.tier}</td><td><Badge>{m.status}</Badge></td><td>Renews {fmtDate(m.renewalDate)}</td><td>{money(m.amountCents)}</td></tr>
                ))}
                {regs.map(({ r, e }) => (
                  <tr key={`r${r.id}`}><td><Link href={`/events/${e.id}`}>{e.name}</Link></td><td><Badge>{r.status}</Badge></td><td>{fmtDate(e.date)}</td><td>{r.paid ? "Paid" : ""}</td></tr>
                ))}
              </tbody></table>
            </TableCard>
          )}
        </div>
        <div className="space-y-6">
          <Card title="Details">
            <form action={updateContact.bind(null, c.id)} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="First name"><input name="firstName" defaultValue={c.firstName ?? ""} className="input" /></Field>
                <Field label="Last name"><input name="lastName" defaultValue={c.lastName ?? ""} className="input" /></Field>
              </div>
              <Field label="Email"><input name="email" type="email" defaultValue={c.email ?? ""} className="input" /></Field>
              <Field label="Phone"><input name="phone" defaultValue={c.phone ?? ""} className="input" /></Field>
              <Field label="Title"><input name="title" defaultValue={c.title ?? ""} className="input" /></Field>
              <Field label="Company"><select name="clientId" defaultValue={c.clientId ?? ""} className="input"><Options items={clients} empty="None" /></select></Field>
              <Field label="Tags"><input name="tags" defaultValue={c.tags} className="input" /></Field>
              <ConsentFields type={c.consentType} date={c.consentDate} source={c.consentSource} />
              <Field label="Last contact"><input type="date" name="lastContact" defaultValue={c.lastContact ?? ""} className="input" /></Field>
              <Field label="Notes"><textarea name="notes" defaultValue={c.notes ?? ""} rows={4} className="input" /></Field>
              <SubmitButton>Save</SubmitButton>
            </form>
          </Card>
          <Card title="Subscription">
            <p className="mb-3 text-sm text-muted">
              {c.unsubscribed ? `Unsubscribed ${fmtDateTime(c.unsubscribedAt)}. Only resubscribe if they asked you to.` : "Subscribed to marketing email."}
            </p>
            <form action={setSubscribed.bind(null, c.id, c.unsubscribed)}>
              <SubmitButton className="btn-secondary" confirm={c.unsubscribed ? "Only do this if the person asked to be resubscribed. Continue?" : undefined}>
                {c.unsubscribed ? "Resubscribe" : "Unsubscribe"}
              </SubmitButton>
            </form>
          </Card>
          <form action={deleteContact.bind(null, c.id)}>
            <SubmitButton className="btn-danger" confirm="Delete this contact permanently?">Delete contact</SubmitButton>
          </form>
        </div>
      </div>
    </>
  );
}

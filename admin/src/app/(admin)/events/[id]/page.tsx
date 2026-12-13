import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { contactName, fmtDate, money } from "@/lib/util";
import { Badge, Card, Field, PageHeader, Stat, TableCard } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { attendeesToList, deleteEvent, register, removeRegistration, setRegistration, updateEvent } from "../actions";
import { EventFields } from "../event-fields";

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const [e] = await db.select().from(schema.events).where(eq(schema.events.id, id));
  if (!e) notFound();
  const [regs, sponsors] = await Promise.all([
    db.select({ r: schema.registrations, c: schema.contacts }).from(schema.registrations)
      .innerJoin(schema.contacts, eq(schema.contacts.id, schema.registrations.contactId))
      .where(eq(schema.registrations.eventId, id)).orderBy(asc(schema.contacts.lastName)),
    db.select().from(schema.sponsorships).where(eq(schema.sponsorships.eventId, id)),
  ]);
  const active = regs.filter((x) => x.r.status !== "cancelled");
  const attended = regs.filter((x) => x.r.status === "attended").length;
  const presenting = sponsors.find((s) => s.isPresenting);

  return (
    <>
      <PageHeader title={e.name} subtitle={<>{fmtDate(e.date)}{e.startTime && ` · ${e.startTime}`}{e.venue && ` · ${e.venue}`} · <Badge>{e.status}</Badge>{presenting && ` · Presented by ${presenting.sponsorName}`}</>}
        actions={<form action={attendeesToList.bind(null, id)}><SubmitButton className="btn-secondary">Registrants → email list</SubmitButton></form>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Registered" value={active.length} hint={e.capacity ? `of ${e.capacity}` : undefined} />
        <Stat label="Attended" value={attended} />
        <Stat label="Ticket revenue" value={money(active.filter((x) => x.r.paid).length * e.ticketPriceCents)} hint={e.ticketPriceCents ? `${money(e.ticketPriceCents)} each` : "Free"} />
        <Stat label="Sponsorship" value={money(sponsors.reduce((s, x) => s + x.amountCents, 0))} href="/sponsors" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <form action={register.bind(null, id)} className="card flex flex-wrap items-center gap-2 p-3">
            <input name="email" type="email" placeholder="Email" className="input w-56" required />
            <input name="firstName" placeholder="First name" className="input w-32" />
            <input name="lastName" placeholder="Last name" className="input w-32" />
            <label className="flex items-center gap-1 text-sm font-normal"><input type="checkbox" name="paid" /> Paid</label>
            <label className="flex items-center gap-1 text-sm font-normal" title="They ticked a box agreeing to receive email"><input type="checkbox" name="optIn" /> Opted in to emails</label>
            <SubmitButton className="btn-secondary">Register</SubmitButton>
          </form>
          <TableCard title="Registrations" empty={regs.length === 0 && "No one registered yet."}>
            <table className="table"><tbody>{regs.map(({ r, c }) => (
              <tr key={r.id}>
                <td><Link href={`/contacts/${c.id}`}>{contactName(c)}</Link><div className="text-xs text-muted">{c.email}</div></td>
                <td>
                  <form action={setRegistration.bind(null, r.id, id)} className="flex items-center gap-2">
                    <select name="status" defaultValue={r.status} className="input w-32 py-1 text-xs">
                      <option value="registered">Registered</option><option value="attended">Attended</option><option value="no_show">No-show</option><option value="cancelled">Cancelled</option>
                    </select>
                    <label className="flex items-center gap-1 text-xs font-normal"><input type="checkbox" name="paid" defaultChecked={r.paid} /> Paid</label>
                    <button className="btn-secondary btn-sm">Save</button>
                  </form>
                </td>
                <td className="w-8"><form action={removeRegistration.bind(null, r.id, id)}><button className="text-muted hover:text-red-700">×</button></form></td>
              </tr>
            ))}</tbody></table>
          </TableCard>
          {sponsors.length > 0 && (
            <TableCard title="Sponsors">
              <table className="table"><tbody>{sponsors.map((s) => (
                <tr key={s.id}><td>{s.sponsorName}{s.isPresenting && <Badge tone="amber">presenting</Badge>}</td><td>{s.tier}</td><td><Badge>{s.status}</Badge></td><td className="text-right">{money(s.amountCents)}</td></tr>
              ))}</tbody></table>
            </TableCard>
          )}
        </div>
        <div className="space-y-6">
          <Card title="Details">
            <form action={updateEvent.bind(null, id)} className="space-y-3"><EventFields e={e} /><SubmitButton>Save</SubmitButton></form>
          </Card>
          <form action={deleteEvent.bind(null, id)}><SubmitButton className="btn-danger" confirm="Delete this event and its registrations?">Delete event</SubmitButton></form>
        </div>
      </div>
    </>
  );
}

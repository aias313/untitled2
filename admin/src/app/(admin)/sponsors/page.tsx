import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";
import { money } from "@/lib/util";
import { Badge, BizDot, BusinessSelect, Card, Field, Options, PageHeader, Stat, TableCard } from "@/components/ui";
import { AutoSubmitSelect, SubmitButton } from "@/components/client";
import { addSponsorship, deleteSponsorship, invoiceSponsorship, setSponsorshipStatus } from "../events/actions";

export default async function SponsorsPage() {
  const { businesses, current, byId } = await getScope();
  const rows = await db.select({ s: schema.sponsorships, event: schema.events.name }).from(schema.sponsorships)
    .leftJoin(schema.events, eq(schema.events.id, schema.sponsorships.eventId))
    .where(scoped(schema.sponsorships.businessId, current)).orderBy(desc(schema.sponsorships.createdAt));
  const [events, clients] = await Promise.all([
    db.select({ id: schema.events.id, name: schema.events.name }).from(schema.events).where(scoped(schema.events.businessId, current)),
    db.select({ id: schema.clients.id, name: schema.clients.name }).from(schema.clients).where(scoped(schema.clients.businessId, current)),
  ]);
  const sum = (st: string[]) => rows.filter((r) => st.includes(r.s.status)).reduce((a, r) => a + r.s.amountCents, 0);

  return (
    <>
      <PageHeader title="Sponsors" />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Prospects" value={money(sum(["prospect"]))} />
        <Stat label="Committed / invoiced" value={money(sum(["committed", "invoiced"]))} />
        <Stat label="Paid" value={money(sum(["paid"]))} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <TableCard empty={rows.length === 0 && "No sponsors yet."}>
          <table className="table">
            <thead><tr><th>Sponsor</th><th>Event</th><th className="text-right">Amount</th><th>Status</th><th></th></tr></thead>
            <tbody>{rows.map(({ s, event }) => (
              <tr key={s.id}>
                <td className="font-medium">{s.clientId ? <Link href={`/clients/${s.clientId}`}>{s.sponsorName}</Link> : s.sponsorName} {s.isPresenting && <Badge tone="amber">presenting</Badge>}
                  <div className="flex gap-2 text-xs font-normal text-muted"><BizDot biz={byId.get(s.businessId)} />{s.tier}</div></td>
                <td>{event && s.eventId ? <Link href={`/events/${s.eventId}`}>{event}</Link> : "Season / general"}</td>
                <td className="text-right">{money(s.amountCents)}</td>
                <td className="w-32">
                  <form action={setSponsorshipStatus.bind(null, s.id)}>
                    <AutoSubmitSelect name="status" defaultValue={s.status} className="input py-1 text-xs">
                      <option value="prospect">Prospect</option><option value="committed">Committed</option><option value="invoiced">Invoiced</option><option value="paid">Paid</option>
                    </AutoSubmitSelect>
                  </form>
                </td>
                <td className="whitespace-nowrap">
                  {s.status === "committed" && <form action={invoiceSponsorship.bind(null, s.id)} className="inline"><SubmitButton className="btn-secondary btn-sm">Invoice</SubmitButton></form>}
                  <form action={deleteSponsorship.bind(null, s.id)} className="inline"><SubmitButton className="ml-1 text-muted hover:text-red-700" confirm="Delete?">×</SubmitButton></form>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </TableCard>
        <Card title="Add sponsor">
          <form action={addSponsorship} className="space-y-3">
            <Field label="Business"><BusinessSelect businesses={businesses} current={current} /></Field>
            <Field label="Sponsor name"><input name="sponsorName" className="input" required /></Field>
            <Field label="Linked client"><select name="clientId" className="input"><Options items={clients} empty="None (created on invoice)" /></select></Field>
            <Field label="Event"><select name="eventId" className="input"><Options items={events} empty="Season / general" /></select></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tier"><input name="tier" className="input" placeholder="Presenting, Gold…" required /></Field>
              <Field label="Amount"><input name="amount" className="input" inputMode="decimal" /></Field>
            </div>
            <Field label="Status">
              <select name="status" className="input"><option value="prospect">Prospect</option><option value="committed">Committed</option></select>
            </Field>
            <label className="flex items-center gap-2 text-sm font-normal"><input type="checkbox" name="isPresenting" /> Presenting sponsor</label>
            <SubmitButton>Add sponsor</SubmitButton>
          </form>
        </Card>
      </div>
    </>
  );
}

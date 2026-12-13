import Link from "next/link";
import { desc, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";
import { fmtDate, today } from "@/lib/util";
import { Badge, BizDot, BusinessSelect, Card, Field, PageHeader, TableCard } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { createEvent } from "./actions";
import { EventFields } from "./event-fields";

export default async function EventsPage() {
  const { businesses, current, byId } = await getScope();
  const regs = sql<number>`(select count(*) from registrations r where r.event_id = ${schema.events.id} and r.status != 'cancelled')`;
  const sponsors = sql<string>`(select group_concat(sponsor_name, ', ') from sponsorships s where s.event_id = ${schema.events.id})`;
  const rows = await db.select({ e: schema.events, regs, sponsors }).from(schema.events).where(scoped(schema.events.businessId, current)).orderBy(desc(schema.events.date));
  const t = today();
  return (
    <>
      <PageHeader title="Events" />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <TableCard empty={rows.length === 0 && "No events yet."}>
          <table className="table">
            <thead><tr><th>Event</th><th>Date</th><th>Registered</th><th>Status</th></tr></thead>
            <tbody>{rows.map(({ e, regs, sponsors }) => (
              <tr key={e.id} className={e.date < t ? "opacity-70" : ""}>
                <td><Link href={`/events/${e.id}`}>{e.name}</Link><div className="flex gap-2 text-xs text-muted"><BizDot biz={byId.get(e.businessId)} />{e.venue}{sponsors && ` · ${sponsors}`}</div></td>
                <td>{fmtDate(e.date)}</td>
                <td>{regs}{e.capacity ? ` / ${e.capacity}` : ""}</td>
                <td><Badge>{e.status}</Badge></td>
              </tr>
            ))}</tbody>
          </table>
        </TableCard>
        <Card title="New event">
          <form action={createEvent} className="space-y-3">
            <Field label="Business"><BusinessSelect businesses={businesses} current={current} /></Field>
            <EventFields />
            <SubmitButton>Create event</SubmitButton>
          </form>
        </Card>
      </div>
    </>
  );
}

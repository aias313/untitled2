import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";
import { addDays, contactName, fmtDate, money, today } from "@/lib/util";
import { BizDot, BusinessSelect, Card, Field, PageHeader, Stat, TableCard } from "@/components/ui";
import { AutoSubmitSelect, SubmitButton } from "@/components/client";
import { addMembership, renewMembership, setMembershipStatus } from "../events/actions";

export default async function MembersPage() {
  const { businesses, current, byId } = await getScope();
  const rows = await db.select({ m: schema.memberships, c: schema.contacts }).from(schema.memberships)
    .innerJoin(schema.contacts, eq(schema.contacts.id, schema.memberships.contactId))
    .where(scoped(schema.memberships.businessId, current)).orderBy(asc(schema.memberships.renewalDate));
  const t = today(), soon = addDays(t, 30);
  const active = rows.filter((r) => r.m.status === "active");
  const due = active.filter((r) => r.m.renewalDate && r.m.renewalDate <= soon);
  const tiers = new Map<string, number>();
  active.forEach((r) => tiers.set(r.m.tier, (tiers.get(r.m.tier) ?? 0) + 1));

  return (
    <>
      <PageHeader title="Members" subtitle="Memberships keep implied email consent fresh: renewing a member resets their 2-year CASL window." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Active members" value={active.length} hint={[...tiers].map(([k, v]) => `${v} ${k}`).join(" · ")} />
        <Stat label="Renewals due (30 days)" value={due.length} />
        <Stat label="Annual membership value" value={money(active.reduce((s, r) => s + r.m.amountCents, 0))} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <TableCard empty={rows.length === 0 && "No members yet."}>
          <table className="table">
            <thead><tr><th>Member</th><th>Tier</th><th>Renews</th><th>Status</th><th></th></tr></thead>
            <tbody>{rows.map(({ m, c }) => (
              <tr key={m.id}>
                <td><Link href={`/contacts/${c.id}`}>{contactName(c)}</Link><div className="flex gap-2 text-xs text-muted"><BizDot biz={byId.get(m.businessId)} />{c.email}</div></td>
                <td>{m.tier}<div className="text-xs text-muted">{money(m.amountCents)}</div></td>
                <td className={m.status === "active" && m.renewalDate && m.renewalDate < t ? "font-medium text-red-700" : ""}>{fmtDate(m.renewalDate)}</td>
                <td className="w-32">
                  <form action={setMembershipStatus.bind(null, m.id)}>
                    <AutoSubmitSelect name="status" defaultValue={m.status} className="input py-1 text-xs">
                      <option value="active">Active</option><option value="lapsed">Lapsed</option><option value="cancelled">Cancelled</option>
                    </AutoSubmitSelect>
                  </form>
                </td>
                <td><form action={renewMembership.bind(null, m.id)}><SubmitButton className="btn-secondary btn-sm">Renew 1 yr</SubmitButton></form></td>
              </tr>
            ))}</tbody>
          </table>
        </TableCard>
        <Card title="Add member">
          <form action={addMembership} className="space-y-3">
            <Field label="Business"><BusinessSelect businesses={businesses} current={current} /></Field>
            <Field label="Email"><input name="email" type="email" className="input" required /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="First name"><input name="firstName" className="input" /></Field>
              <Field label="Last name"><input name="lastName" className="input" /></Field>
            </div>
            <Field label="Tier"><input name="tier" className="input" placeholder="Individual, Student, Corporate…" required /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Fee"><input name="amount" className="input" inputMode="decimal" /></Field>
              <Field label="Start"><input type="date" name="startDate" defaultValue={t} className="input" /></Field>
            </div>
            <Field label="Renewal date"><input type="date" name="renewalDate" defaultValue={`${Number(t.slice(0, 4)) + 1}${t.slice(4)}`} className="input" /></Field>
            <SubmitButton>Add member</SubmitButton>
          </form>
        </Card>
      </div>
    </>
  );
}

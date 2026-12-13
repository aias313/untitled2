import Link from "next/link";
import { asc, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";
import { BizDot, BusinessSelect, Card, Field, PageHeader, TableCard } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { createList } from "../actions";

export default async function ListsPage() {
  const { businesses, current, byId } = await getScope();
  const members = sql<number>`(select count(*) from list_members m where m.list_id = ${schema.emailLists.id})`;
  const rows = await db.select({ l: schema.emailLists, members }).from(schema.emailLists)
    .where(scoped(schema.emailLists.businessId, current)).orderBy(asc(schema.emailLists.name));
  return (
    <>
      <PageHeader title="Email lists" subtitle="Named lists of contacts. Campaigns always go to a list, never to typed-in addresses." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <TableCard empty={rows.length === 0 && "No lists yet."}>
          <table className="table">
            <thead><tr><th>List</th><th>Business</th><th>Members</th></tr></thead>
            <tbody>{rows.map(({ l, members }) => (
              <tr key={l.id}><td><Link href={`/email/lists/${l.id}`}>{l.name}</Link><div className="text-xs text-muted">{l.description}</div></td><td><BizDot biz={byId.get(l.businessId)} /></td><td>{members}</td></tr>
            ))}</tbody>
          </table>
        </TableCard>
        <Card title="New list">
          <form action={createList} className="space-y-3">
            <Field label="Business"><BusinessSelect businesses={businesses} current={current} /></Field>
            <Field label="Name"><input name="name" className="input" required /></Field>
            <Field label="Description"><input name="description" className="input" /></Field>
            <SubmitButton>Create list</SubmitButton>
          </form>
        </Card>
      </div>
    </>
  );
}

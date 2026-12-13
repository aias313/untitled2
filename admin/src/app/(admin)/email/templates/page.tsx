import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";
import { STARTERS } from "@/lib/email-starters";
import { BizDot, BusinessSelect, Card, Field, PageHeader, TableCard } from "@/components/ui";
import { createTemplate } from "../actions";

export default async function TemplatesPage() {
  const { businesses, current, byId } = await getScope();
  const rows = await db.select().from(schema.emailTemplates).where(scoped(schema.emailTemplates.businessId, current)).orderBy(asc(schema.emailTemplates.name));
  return (
    <>
      <PageHeader title="Email templates" subtitle="Reusable designs. New campaigns can start from one." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <TableCard empty={rows.length === 0 && "No templates yet. Start from one of the designs on the right."}>
          <table className="table"><tbody>{rows.map((t) => (
            <tr key={t.id}><td><Link href={`/email/templates/${t.id}`}>{t.name}</Link></td><td><BizDot biz={byId.get(t.businessId)} /></td><td className="text-muted">{t.subject}</td></tr>
          ))}</tbody></table>
        </TableCard>
        <Card title="New template">
          <div className="space-y-3">
            {STARTERS.map((s) => (
              <form key={s.key} action={createTemplate} className="flex items-center justify-between gap-2 rounded-md border border-line p-2">
                <input type="hidden" name="name" value={s.name} />
                <input type="hidden" name="subject" value={s.subject} />
                <input type="hidden" name="html" value={s.html} />
                <div className="flex-1">
                  <div className="text-sm font-medium">{s.name}</div>
                  <BusinessSelect businesses={businesses} current={current} />
                </div>
                <button className="btn-secondary btn-sm">Use</button>
              </form>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}

import Link from "next/link";
import { desc, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";
import { mailMode } from "@/lib/mailer";
import { fmtDateTime } from "@/lib/util";
import { Badge, BizDot, BusinessSelect, Card, Field, PageHeader, TableCard } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { createCampaign } from "./actions";

export default async function CampaignsPage() {
  const { businesses, current, byId } = await getScope();
  const sent = sql<number>`(select count(*) from campaign_sends s where s.campaign_id = ${schema.campaigns.id} and s.status = 'sent')`;
  const opened = sql<number>`(select count(*) from campaign_sends s where s.campaign_id = ${schema.campaigns.id} and s.opened_at is not null)`;
  const clicked = sql<number>`(select count(*) from campaign_sends s where s.campaign_id = ${schema.campaigns.id} and s.clicked_at is not null)`;
  const rows = await db.select({ c: schema.campaigns, sent, opened, clicked }).from(schema.campaigns)
    .where(scoped(schema.campaigns.businessId, current)).orderBy(desc(schema.campaigns.createdAt));
  const [lists, templates] = await Promise.all([
    db.select().from(schema.emailLists).where(scoped(schema.emailLists.businessId, current)),
    db.select().from(schema.emailTemplates).where(scoped(schema.emailTemplates.businessId, current)),
  ]);
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

  return (
    <>
      <PageHeader title="Email campaigns" subtitle={mailMode() === "log" ? "SMTP is not configured: emails are written to the server log instead of sent." : "Every recipient gets their own email. Nobody sees anyone else's address."} />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <TableCard empty={rows.length === 0 && "No campaigns yet."}>
          <table className="table">
            <thead><tr><th>Campaign</th><th>Business</th><th>Status</th><th>Sent</th><th>Opens</th><th>Clicks</th></tr></thead>
            <tbody>{rows.map(({ c, sent, opened, clicked }) => (
              <tr key={c.id}>
                <td><Link href={`/email/${c.id}`}>{c.name}</Link><div className="text-xs text-muted">{c.subject || "No subject"}</div></td>
                <td><BizDot biz={byId.get(c.businessId)} /></td>
                <td><Badge>{c.status}</Badge><div className="text-xs text-muted">{c.status === "scheduled" ? fmtDateTime(c.scheduledAt) : c.sentAt ? fmtDateTime(c.sentAt) : ""}</div></td>
                <td>{sent || "—"}</td><td>{pct(opened, sent)}</td><td>{pct(clicked, sent)}</td>
              </tr>
            ))}</tbody>
          </table>
        </TableCard>
        <Card title="New campaign">
          <form action={createCampaign} className="space-y-3">
            <Field label="Business"><BusinessSelect businesses={businesses} current={current} /></Field>
            <Field label="Internal name"><input name="name" className="input" placeholder="April event announcement" required /></Field>
            <Field label="List">
              <select name="listId" className="input"><option value="">Choose later</option>
                {lists.map((l) => <option key={l.id} value={l.id}>{byId.get(l.businessId)?.shortName}: {l.name}</option>)}
              </select>
            </Field>
            <Field label="Start from template">
              <select name="templateId" className="input"><option value="">Blank</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
            <SubmitButton>Create draft</SubmitButton>
          </form>
        </Card>
      </div>
    </>
  );
}

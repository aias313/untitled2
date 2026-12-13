import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getBusinesses } from "@/lib/scope";
import { mailMode } from "@/lib/mailer";
import { appUrl } from "@/lib/util";
import { Badge, Card, Field, PageHeader, TableCard } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { addCategory, createBusiness } from "./actions";
import { BusinessFields } from "./business-fields";

export default async function SettingsPage() {
  const businesses = await getBusinesses();
  const cats = await db.select().from(schema.categories).orderBy(asc(schema.categories.kind), asc(schema.categories.name));
  const cron = !!process.env.CRON_SECRET;
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-6 lg:grid-cols-2">
        <TableCard title="Businesses">
          <table className="table"><tbody>{businesses.map((b) => (
            <tr key={b.id}>
              <td><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: b.color }} /><Link href={`/settings/${b.id}`}>{b.name}</Link></td>
              <td className="text-xs text-muted">{b.address ? "" : "No mailing address"}</td>
            </tr>
          ))}</tbody></table>
        </TableCard>
        <Card title="Connections">
          <ul className="space-y-3 text-sm">
            <li className="flex justify-between gap-3"><div><div className="font-medium">Outgoing email (SMTP)</div><div className="text-xs text-muted">Set SMTP_URL. Any provider works: Amazon SES, Postmark, Resend, Brevo SMTP, Google Workspace.</div></div><Badge tone={mailMode() === "smtp" ? "green" : "amber"}>{mailMode() === "smtp" ? "connected" : "logging only"}</Badge></li>
            <li className="flex justify-between gap-3"><div><div className="font-medium">Social publishing webhook</div><div className="text-xs text-muted">Set SOCIAL_WEBHOOK_URL to a Zapier / Make / n8n webhook that posts to your networks. Without it, due posts wait for you to copy and post.</div></div><Badge tone={process.env.SOCIAL_WEBHOOK_URL ? "green" : "gray"}>{process.env.SOCIAL_WEBHOOK_URL ? "connected" : "manual"}</Badge></li>
            <li className="flex justify-between gap-3"><div><div className="font-medium">Scheduler</div><div className="text-xs text-muted">Call <code>{appUrl()}/api/cron</code> every minute with header <code>Authorization: Bearer $CRON_SECRET</code>, or run <code>npm run worker</code>.</div></div><Badge tone={cron ? "green" : "amber"}>{cron ? "secret set" : "no secret"}</Badge></li>
          </ul>
        </Card>
        <Card title="Add a business">
          <form action={createBusiness} className="space-y-4"><BusinessFields /><SubmitButton>Add business</SubmitButton></form>
        </Card>
        <Card title="Categories">
          <div className="mb-4 grid grid-cols-2 gap-4 text-sm">
            {(["income", "expense"] as const).map((k) => (
              <div key={k}><div className="mb-1 text-xs font-semibold uppercase text-muted">{k}</div>
                <ul className="space-y-0.5">{cats.filter((c) => c.kind === k).map((c) => <li key={c.id}>{c.name}</li>)}</ul></div>
            ))}
          </div>
          <form action={addCategory} className="flex gap-2">
            <input name="name" placeholder="New category" className="input" required />
            <select name="kind" className="input w-32"><option value="expense">Expense</option><option value="income">Income</option></select>
            <SubmitButton className="btn-secondary">Add</SubmitButton>
          </form>
        </Card>
      </div>
    </>
  );
}

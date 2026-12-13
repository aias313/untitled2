import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, gt, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { preflight } from "@/lib/campaigns";
import { mailMode } from "@/lib/mailer";
import { contactName, fmtDateTime, isoToZonedInput } from "@/lib/util";
import { Badge, Card, Field, PageHeader, Stat, TableCard } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { HtmlEditor } from "@/components/html-editor";
import { deleteCampaign, duplicateCampaign, saveCampaign, scheduleCampaign, sendCampaign, testCampaign, unscheduleCampaign } from "../actions";

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const [row] = await db.select({ c: schema.campaigns, b: schema.businesses }).from(schema.campaigns)
    .innerJoin(schema.businesses, eq(schema.businesses.id, schema.campaigns.businessId)).where(eq(schema.campaigns.id, id));
  if (!row) notFound();
  const { c, b } = row;
  const lists = await db.select().from(schema.emailLists).where(eq(schema.emailLists.businessId, c.businessId));
  const locked = c.status === "sending" || c.status === "sent";

  if (locked) {
    const counts = await db.select({ status: schema.campaignSends.status, n: sql<number>`count(*)` }).from(schema.campaignSends)
      .where(eq(schema.campaignSends.campaignId, id)).groupBy(schema.campaignSends.status);
    const n = (s: string) => counts.find((x) => x.status === s)?.n ?? 0;
    const [opens] = await db.select({ n: sql<number>`count(*)` }).from(schema.campaignSends).where(and(eq(schema.campaignSends.campaignId, id), isNotNull(schema.campaignSends.openedAt)));
    const [clicks] = await db.select({ n: sql<number>`count(*)` }).from(schema.campaignSends).where(and(eq(schema.campaignSends.campaignId, id), isNotNull(schema.campaignSends.clickedAt)));
    const [unsubs] = await db.select({ n: sql<number>`count(*)` }).from(schema.campaignSends)
      .innerJoin(schema.contacts, eq(schema.contacts.id, schema.campaignSends.contactId))
      .where(and(eq(schema.campaignSends.campaignId, id), eq(schema.contacts.unsubscribed, true), gt(schema.contacts.unsubscribedAt, c.sentAt ?? c.createdAt)));
    const failed = await db.select().from(schema.campaignSends).where(and(eq(schema.campaignSends.campaignId, id), eq(schema.campaignSends.status, "failed")));
    const delivered = n("sent");
    return (
      <>
        <PageHeader title={c.name} subtitle={<><Badge>{c.status}</Badge> “{c.subject}” {c.sentAt && `· ${fmtDateTime(c.sentAt)}`}</>}
          actions={<form action={duplicateCampaign.bind(null, id)}><SubmitButton className="btn-secondary">Duplicate</SubmitButton></form>} />
        <div className="mb-6 grid gap-4 sm:grid-cols-5">
          <Stat label="Sent" value={delivered} hint={n("queued") + n("sending") ? `${n("queued") + n("sending")} still queued` : undefined} />
          <Stat label="Opened" value={opens.n} hint={delivered ? `${Math.round((opens.n / delivered) * 100)}% (approx.)` : undefined} />
          <Stat label="Clicked" value={clicks.n} hint={delivered ? `${Math.round((clicks.n / delivered) * 100)}%` : undefined} />
          <Stat label="Unsubscribed" value={unsubs.n} />
          <Stat label="Failed" value={n("failed")} />
        </div>
        {failed.length > 0 && (
          <TableCard title="Failures"><table className="table"><tbody>{failed.map((f) => <tr key={f.id}><td>{f.email}</td><td className="text-red-700">{f.error}</td></tr>)}</tbody></table></TableCard>
        )}
        <Card title="What was sent" className="mt-6"><iframe title="Sent email" srcDoc={c.html} className="h-[560px] w-full rounded border border-line" sandbox="" /></Card>
      </>
    );
  }

  const { checks, ready, recipients } = await preflight(c, b);
  const testTo = c.testSentTo ?? process.env.TEST_EMAIL ?? b.senderEmail ?? b.email ?? "";
  const excludedByReason = new Map<string, number>();
  recipients?.excluded.forEach((e) => excludedByReason.set(e.reason, (excludedByReason.get(e.reason) ?? 0) + 1));

  return (
    <>
      <PageHeader title={c.name} subtitle={<><Badge>{c.status}</Badge> {b.name}{c.status === "scheduled" && ` · sends ${fmtDateTime(c.scheduledAt)}`}</>}
        actions={<form action={duplicateCampaign.bind(null, id)}><SubmitButton className="btn-secondary">Duplicate</SubmitButton></form>} />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card title="Content">
          <form action={saveCampaign.bind(null, id)} className="space-y-3">
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="Internal name"><input name="name" defaultValue={c.name} className="input" required /></Field>
              <Field label="List">
                <select name="listId" defaultValue={c.listId ?? ""} className="input"><option value="">Choose…</option>
                  {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </Field>
              <Field label="Subject" className="md:col-span-2"><input name="subject" defaultValue={c.subject} className="input" /></Field>
              <Field label="Preview text" className="md:col-span-2" hint="Shown after the subject in most inboxes."><input name="previewText" defaultValue={c.previewText ?? ""} className="input" /></Field>
              <Field label="From name"><input name="fromName" defaultValue={c.fromName ?? ""} placeholder={b.senderName ?? b.name} className="input" /></Field>
              <Field label="From email"><input name="fromEmail" type="email" defaultValue={c.fromEmail ?? ""} placeholder={b.senderEmail ?? b.email ?? ""} className="input" /></Field>
              <Field label="Reply-to"><input name="replyTo" type="email" defaultValue={c.replyTo ?? ""} placeholder={b.replyTo ?? b.senderEmail ?? ""} className="input" /></Field>
            </div>
            <HtmlEditor name="html" defaultValue={c.html} />
            <SubmitButton>Save</SubmitButton>
            <p className="text-xs text-muted">Saving after a test send means you'll need to send a fresh test.</p>
          </form>
        </Card>
        <div className="space-y-4">
          <Card title="Pre-send checks">
            <ul className="space-y-2 text-sm">
              {checks.map((ch) => (
                <li key={ch.label} className="flex gap-2">
                  <span className={ch.ok ? "text-emerald-600" : "text-red-600"}>{ch.ok ? "✓" : "✗"}</span>
                  <div><div className="font-medium">{ch.label}</div>{ch.detail && <div className="text-xs text-muted">{ch.detail}</div>}</div>
                </li>
              ))}
            </ul>
            {excludedByReason.size > 0 && (
              <div className="mt-3 rounded-md bg-canvas p-2 text-xs text-muted">
                Excluded: {[...excludedByReason].map(([r, n]) => `${n} × ${r.toLowerCase()}`).join("; ")}
              </div>
            )}
            {c.listId && <Link href={`/email/lists/${c.listId}`} className="mt-2 inline-block text-xs">Review the list</Link>}
          </Card>
          <Card title="1. Send a test">
            <form action={testCampaign.bind(null, id)} className="space-y-2">
              <input name="to" type="email" defaultValue={testTo} className="input" required />
              <SubmitButton className="btn-secondary">Send test</SubmitButton>
              {c.testSentAt && <p className="text-xs text-muted">Last test to {c.testSentTo} at {c.testSentAt} UTC.</p>}
              {mailMode() === "log" && <p className="text-xs text-amber-700">SMTP not configured: the test is only logged.</p>}
            </form>
          </Card>
          <Card title="2. Send or schedule">
            {c.status === "scheduled" ? (
              <form action={unscheduleCampaign.bind(null, id)} className="space-y-2">
                <p className="text-sm">Scheduled for <strong>{fmtDateTime(c.scheduledAt)}</strong> to {recipients?.eligible.length ?? 0} people.</p>
                <SubmitButton className="btn-secondary">Unschedule</SubmitButton>
              </form>
            ) : !ready ? (
              <p className="text-sm text-muted">Resolve the failed checks above first.</p>
            ) : (
              <div className="space-y-4">
                <form action={sendCampaign.bind(null, id)} className="space-y-2">
                  <p className="text-sm">“{c.subject}” to <strong>{recipients!.eligible.length}</strong> recipients on <strong>{lists.find((l) => l.id === c.listId)?.name}</strong>, from {c.fromEmail ?? b.senderEmail ?? b.email}.</p>
                  <label className="flex gap-2 text-sm font-normal"><input type="checkbox" name="confirm" required /> I checked the test email and want to send this.</label>
                  <SubmitButton confirm={`Send to ${recipients!.eligible.length} people now? This can't be undone.`}>Send now</SubmitButton>
                </form>
                <form action={scheduleCampaign.bind(null, id)} className="space-y-2 border-t border-line pt-3">
                  <input type="datetime-local" name="scheduledAt" defaultValue={isoToZonedInput(new Date(Date.now() + 3600e3).toISOString())} className="input" required />
                  <label className="flex gap-2 text-sm font-normal"><input type="checkbox" name="confirm" required /> I checked the test email.</label>
                  <SubmitButton className="btn-secondary">Schedule</SubmitButton>
                </form>
              </div>
            )}
          </Card>
          {recipients && recipients.eligible.length > 0 && (
            <Card title="Recipients preview">
              <ul className="max-h-48 overflow-y-auto text-xs text-muted">
                {recipients.eligible.slice(0, 100).map((r) => <li key={r.id}>{contactName(r)} · {r.email}</li>)}
                {recipients.eligible.length > 100 && <li>…and {recipients.eligible.length - 100} more</li>}
              </ul>
            </Card>
          )}
          <form action={deleteCampaign.bind(null, id)}><SubmitButton className="btn-danger" confirm="Delete this draft?">Delete campaign</SubmitButton></form>
        </div>
      </div>
    </>
  );
}

import Link from "next/link";
import { and, asc, eq, gte, inArray, lte, ne, notInArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";
import { addDays, contactName, fmtDate, fmtDateTime, hours, money, today } from "@/lib/util";
import { Badge, BizDot, Card, Empty, PageHeader, Stat } from "@/components/ui";

export default async function Dashboard() {
  const { current, businesses, byId } = await getScope();
  const t = today(), month = t.slice(0, 7), year = t.slice(0, 4), in7 = addDays(t, 7), in14 = addDays(t, 14);
  const weekStart = addDays(t, -((new Date().getDay() + 6) % 7));
  const nowIso = new Date().toISOString(), weekIso = new Date(Date.now() + 7 * 864e5).toISOString();

  const [txYear, openInvoices, deals, tasks, time, posts, events, campaigns, renewals] = await Promise.all([
    db.select().from(schema.transactions).where(and(scoped(schema.transactions.businessId, current), gte(schema.transactions.date, `${year}-01-01`))),
    db.select({ i: schema.invoices, client: schema.clients.name }).from(schema.invoices).leftJoin(schema.clients, eq(schema.clients.id, schema.invoices.clientId))
      .where(and(scoped(schema.invoices.businessId, current), eq(schema.invoices.status, "sent"))).orderBy(asc(schema.invoices.dueDate)),
    db.select().from(schema.deals).where(and(scoped(schema.deals.businessId, current), notInArray(schema.deals.stage, ["won", "lost"]))),
    db.select({ k: schema.tasks, project: schema.projects.name }).from(schema.tasks).leftJoin(schema.projects, eq(schema.projects.id, schema.tasks.projectId))
      .where(and(scoped(schema.tasks.businessId, current), ne(schema.tasks.status, "done"), lte(schema.tasks.dueDate, in7))).orderBy(asc(schema.tasks.dueDate)),
    db.select({ e: schema.timeEntries, rate: schema.projects.hourlyRateCents }).from(schema.timeEntries).innerJoin(schema.projects, eq(schema.projects.id, schema.timeEntries.projectId))
      .where(scoped(schema.timeEntries.businessId, current)),
    db.select().from(schema.socialPosts).where(and(scoped(schema.socialPosts.businessId, current), inArray(schema.socialPosts.status, ["scheduled", "due", "failed"]), lte(schema.socialPosts.scheduledAt, weekIso))).orderBy(asc(schema.socialPosts.scheduledAt)),
    db.select().from(schema.events).where(and(scoped(schema.events.businessId, current), gte(schema.events.date, t), ne(schema.events.status, "cancelled"))).orderBy(asc(schema.events.date)).limit(4),
    db.select().from(schema.campaigns).where(and(scoped(schema.campaigns.businessId, current), inArray(schema.campaigns.status, ["scheduled", "sending"]))),
    db.select({ m: schema.memberships, c: schema.contacts }).from(schema.memberships).innerJoin(schema.contacts, eq(schema.contacts.id, schema.memberships.contactId))
      .where(and(scoped(schema.memberships.businessId, current), eq(schema.memberships.status, "active"), lte(schema.memberships.renewalDate, addDays(t, 30)))),
  ]);

  const net = (rows: typeof txYear, kind: "income" | "expense") => rows.filter((r) => r.kind === kind).reduce((s, r) => s + r.amountCents - r.taxCents, 0);
  const txMonth = txYear.filter((r) => r.date.startsWith(month));
  const overdue = openInvoices.filter((r) => r.i.dueDate < t);
  const unbilled = time.filter((r) => r.e.billable && !r.e.invoiceId);
  const closing = deals.filter((d) => d.expectedClose && d.expectedClose <= in14);
  const duePosts = posts.filter((p) => p.status !== "scheduled" || (p.scheduledAt ?? "") <= nowIso);
  const uncategorised = txYear.filter((r) => !r.categoryId).length;

  return (
    <>
      <PageHeader title={current ? current.name : "All businesses"} subtitle={new Date().toLocaleDateString("en-CA", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "America/Toronto" })} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Revenue this month" value={money(net(txMonth, "income"))} hint={`Expenses ${money(net(txMonth, "expense"))}`} href="/reports" />
        <Stat label={`Profit ${year} to date`} value={money(net(txYear, "income") - net(txYear, "expense"))} hint={`Revenue ${money(net(txYear, "income"))}`} href="/reports" />
        <Stat label="Owed to you" value={money(openInvoices.reduce((s, r) => s + r.i.totalCents, 0))} hint={overdue.length ? <span className="text-red-700">{overdue.length} overdue · {money(overdue.reduce((s, r) => s + r.i.totalCents, 0))}</span> : `${openInvoices.length} open invoices`} href="/invoices?status=sent" />
        <Stat label="Unbilled time" value={money(unbilled.reduce((s, r) => s + Math.round((r.e.minutes / 60) * r.rate), 0))} hint={`${hours(unbilled.reduce((s, r) => s + r.e.minutes, 0))}h · ${hours(time.filter((r) => r.e.date >= weekStart).reduce((s, r) => s + r.e.minutes, 0))}h this week`} href="/time" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Needs attention" pad={false}>
          {overdue.length + tasks.length + duePosts.length + renewals.length + (uncategorised ? 1 : 0) === 0 ? <Empty>All clear.</Empty> : (
            <ul className="divide-y divide-line text-sm">
              {overdue.map(({ i, client }) => (
                <li key={`i${i.id}`} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <span><Badge tone="red">overdue</Badge> <Link href={`/invoices/${i.id}`}>{i.number}</Link> · {client} · due {fmtDate(i.dueDate)}</span>
                  <span className="font-medium">{money(i.totalCents)}</span>
                </li>
              ))}
              {tasks.map(({ k, project }) => (
                <li key={`t${k.id}`} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <span><Badge tone={k.dueDate! < t ? "red" : k.dueDate === t ? "amber" : "gray"}>{k.dueDate! < t ? "late" : k.dueDate === t ? "today" : "this week"}</Badge> <Link href={k.projectId ? `/projects/${k.projectId}` : "/tasks"}>{k.title}</Link>{project && <span className="text-muted"> · {project}</span>}</span>
                  <span className="text-xs text-muted">{fmtDate(k.dueDate)}</span>
                </li>
              ))}
              {duePosts.map((p) => (
                <li key={`p${p.id}`} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <span><Badge>{p.status === "scheduled" ? "due" : p.status}</Badge> <Link href={`/social/${p.id}`}>Post: {p.content.slice(0, 60)}</Link></span>
                  <BizDot biz={byId.get(p.businessId)} />
                </li>
              ))}
              {renewals.map(({ m, c }) => (
                <li key={`m${m.id}`} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <span><Badge tone="amber">renewal</Badge> <Link href="/members">{contactName(c)}</Link> · {m.tier}</span>
                  <span className="text-xs text-muted">{fmtDate(m.renewalDate)}</span>
                </li>
              ))}
              {uncategorised > 0 && (
                <li className="px-4 py-2.5"><Badge tone="amber">books</Badge> <Link href="/transactions?month=all&uncategorized=1">{uncategorised} transactions need a category</Link></li>
              )}
            </ul>
          )}
        </Card>

        <div className="space-y-6">
          <Card title="Pipeline" actions={<Link href="/deals" className="text-xs">Open</Link>}>
            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-semibold">{money(deals.reduce((s, d) => s + d.valueCents, 0))}</span>
              <span className="text-sm text-muted">{deals.length} open deals</span>
            </div>
            {closing.length > 0 && (
              <ul className="mt-3 space-y-1 text-sm">
                {closing.map((d) => <li key={d.id} className="flex justify-between"><span>{d.title} <Badge>{d.stage}</Badge></span><span className="text-muted">{fmtDate(d.expectedClose)}</span></li>)}
              </ul>
            )}
          </Card>
          <Card title="Coming up" pad={false}>
            {events.length + posts.length + campaigns.length === 0 ? <Empty>Nothing scheduled this week.</Empty> : (
              <ul className="divide-y divide-line text-sm">
                {events.map((e) => (
                  <li key={`e${e.id}`} className="flex justify-between px-4 py-2.5"><span>📅 <Link href={`/events/${e.id}`}>{e.name}</Link></span><span className="text-muted">{fmtDate(e.date)}</span></li>
                ))}
                {campaigns.map((c) => (
                  <li key={`c${c.id}`} className="flex justify-between px-4 py-2.5"><span>✉️ <Link href={`/email/${c.id}`}>{c.name}</Link> <Badge>{c.status}</Badge></span><span className="text-muted">{fmtDateTime(c.scheduledAt)}</span></li>
                ))}
                {posts.filter((p) => p.status === "scheduled" && (p.scheduledAt ?? "") > nowIso).map((p) => (
                  <li key={`s${p.id}`} className="flex justify-between gap-3 px-4 py-2.5"><span className="truncate">📣 <Link href={`/social/${p.id}`}>{p.content.slice(0, 60)}</Link></span><span className="whitespace-nowrap text-muted">{fmtDateTime(p.scheduledAt)}</span></li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {!current && businesses.length > 1 && (
        <Card title={`By business, ${year}`} className="mt-6" pad={false}>
          <table className="table">
            <thead><tr><th>Business</th><th className="text-right">Revenue</th><th className="text-right">Expenses</th><th className="text-right">Profit</th><th className="text-right">Owed to you</th></tr></thead>
            <tbody>{businesses.map((b) => {
              const rows = txYear.filter((r) => r.businessId === b.id);
              const inc = net(rows, "income"), exp = net(rows, "expense");
              return (
                <tr key={b.id}>
                  <td><BizDot biz={b} /> <span className="ml-1">{b.name}</span></td>
                  <td className="text-right">{money(inc)}</td><td className="text-right">{money(exp)}</td><td className="text-right font-medium">{money(inc - exp)}</td>
                  <td className="text-right">{money(openInvoices.filter((r) => r.i.businessId === b.id).reduce((s, r) => s + r.i.totalCents, 0))}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </Card>
      )}
    </>
  );
}

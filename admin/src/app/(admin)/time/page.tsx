import Link from "next/link";
import { and, desc, eq, gte } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";
import { addDays, fmtDate, hours, today } from "@/lib/util";
import { Badge, BizDot, Card, Options, PageHeader, Stat, TableCard } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { deleteTime, logTime } from "../projects/actions";

export default async function TimePage() {
  const { current, byId } = await getScope();
  const since = addDays(today(), -60);
  const rows = await db
    .select({ t: schema.timeEntries, project: schema.projects.name })
    .from(schema.timeEntries)
    .innerJoin(schema.projects, eq(schema.projects.id, schema.timeEntries.projectId))
    .where(and(scoped(schema.timeEntries.businessId, current), gte(schema.timeEntries.date, since)))
    .orderBy(desc(schema.timeEntries.date), desc(schema.timeEntries.id));
  const projects = await db.select({ id: schema.projects.id, name: schema.projects.name }).from(schema.projects)
    .where(and(scoped(schema.projects.businessId, current), eq(schema.projects.status, "active")));
  const weekStart = addDays(today(), -((new Date().getDay() + 6) % 7));
  const week = rows.filter((r) => r.t.date >= weekStart);
  const month = rows.filter((r) => r.t.date.slice(0, 7) === today().slice(0, 7));

  return (
    <>
      <PageHeader title="Time" subtitle="Last 60 days." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="This week" value={`${hours(week.reduce((s, r) => s + r.t.minutes, 0))}h`} />
        <Stat label="This month" value={`${hours(month.reduce((s, r) => s + r.t.minutes, 0))}h`} />
        <Stat label="Unbilled (60 days)" value={`${hours(rows.filter((r) => r.t.billable && !r.t.invoiceId).reduce((s, r) => s + r.t.minutes, 0))}h`} />
      </div>
      <Card className="mb-6">
        {projects.length === 0 ? (
          <p className="text-sm text-muted">Create a project first: <Link href="/projects">Projects</Link>.</p>
        ) : (
          <form action={logTime} className="flex flex-wrap items-center gap-2">
            <select name="projectId" className="input w-56" required><Options items={projects} /></select>
            <input type="date" name="date" defaultValue={today()} className="input w-40" />
            <input name="duration" placeholder="1.5 / 1:30 / 90m" className="input w-36" required />
            <input name="description" placeholder="What did you do?" className="input min-w-48 flex-1" />
            <label className="flex items-center gap-1 text-sm font-normal"><input type="checkbox" name="billable" defaultChecked /> Billable</label>
            <SubmitButton>Log</SubmitButton>
          </form>
        )}
      </Card>
      <TableCard empty={rows.length === 0 && "No time logged in the last 60 days."}>
        <table className="table">
          <thead><tr><th>Date</th><th>Project</th><th>Description</th><th>Hours</th><th></th><th></th></tr></thead>
          <tbody>{rows.map(({ t, project }) => (
            <tr key={t.id}>
              <td className="w-28">{fmtDate(t.date)}</td>
              <td><Link href={`/projects/${t.projectId}`}>{project}</Link> <BizDot biz={byId.get(t.businessId)} /></td>
              <td>{t.description}</td>
              <td>{hours(t.minutes)}</td>
              <td>{!t.billable ? <Badge>non-billable</Badge> : t.invoiceId ? <Badge tone="green">invoiced</Badge> : <Badge tone="amber">unbilled</Badge>}</td>
              <td className="w-8">{!t.invoiceId && <form action={deleteTime.bind(null, t.id)}><button className="text-muted hover:text-red-700">×</button></form>}</td>
            </tr>
          ))}</tbody>
        </table>
      </TableCard>
    </>
  );
}

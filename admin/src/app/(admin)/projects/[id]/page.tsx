import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { fmtDate, hours, money, today } from "@/lib/util";
import { Badge, Card, Field, PageHeader, Stat, TableCard } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { createTask, deleteProject, deleteTime, invoiceProjectTime, logTime, updateProject } from "../actions";
import { ProjectFields } from "../project-fields";
import { TaskList } from "../task-list";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, id));
  if (!p) notFound();
  const [tasks, time, invoices, clients] = await Promise.all([
    db.select().from(schema.tasks).where(eq(schema.tasks.projectId, id)).orderBy(asc(schema.tasks.status), asc(schema.tasks.dueDate)),
    db.select().from(schema.timeEntries).where(eq(schema.timeEntries.projectId, id)).orderBy(desc(schema.timeEntries.date)),
    db.select().from(schema.invoices).where(eq(schema.invoices.projectId, id)),
    db.select({ id: schema.clients.id, name: schema.clients.name }).from(schema.clients).where(eq(schema.clients.businessId, p.businessId)),
  ]);
  const total = time.reduce((s, t) => s + t.minutes, 0);
  const unbilled = time.filter((t) => t.billable && !t.invoiceId).reduce((s, t) => s + t.minutes, 0);
  const invoiced = invoices.filter((i) => i.status !== "void").reduce((s, i) => s + i.subtotalCents, 0);

  return (
    <>
      <PageHeader
        title={p.name}
        subtitle={<><Badge>{p.status}</Badge> {p.billingType} {p.hourlyRateCents ? `· ${money(p.hourlyRateCents)}/h` : ""}</>}
        actions={unbilled > 0 && p.hourlyRateCents > 0 && (
          <form action={invoiceProjectTime.bind(null, p.id)}><SubmitButton>Invoice {hours(unbilled)}h unbilled time</SubmitButton></form>
        )}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Hours logged" value={hours(total)} />
        <Stat label="Unbilled" value={`${hours(unbilled)}h`} hint={money(Math.round((unbilled / 60) * p.hourlyRateCents))} />
        <Stat label="Invoiced" value={money(invoiced)} />
        <Stat label="Budget" value={p.budgetCents ? money(p.budgetCents) : "—"} hint={p.budgetCents ? `${Math.round((invoiced / p.budgetCents) * 100)}% used` : undefined} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <TableCard title="Tasks" empty={tasks.length === 0 && "No tasks yet."}>
            <TaskList tasks={tasks} />
          </TableCard>
          <form action={createTask} className="card flex flex-wrap gap-2 p-3">
            <input type="hidden" name="projectId" value={p.id} />
            <input name="title" placeholder="New task" className="input flex-1" required />
            <input type="date" name="dueDate" className="input w-40" />
            <select name="priority" className="input w-28" defaultValue="normal"><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select>
            <SubmitButton className="btn-secondary">Add</SubmitButton>
          </form>
          <TableCard title="Time" empty={time.length === 0 && "No time logged."}>
            <table className="table"><tbody>{time.map((t) => (
              <tr key={t.id}>
                <td className="w-28">{fmtDate(t.date)}</td><td>{t.description}</td><td>{hours(t.minutes)}h</td>
                <td>{!t.billable ? <Badge>non-billable</Badge> : t.invoiceId ? <Link href={`/invoices/${t.invoiceId}`}>invoiced</Link> : <Badge tone="amber">unbilled</Badge>}</td>
                <td className="w-8">{!t.invoiceId && <form action={deleteTime.bind(null, t.id)}><button className="text-muted hover:text-red-700">×</button></form>}</td>
              </tr>
            ))}</tbody></table>
          </TableCard>
          <form action={logTime} className="card flex flex-wrap items-center gap-2 p-3">
            <input type="hidden" name="projectId" value={p.id} />
            <input type="date" name="date" defaultValue={today()} className="input w-40" />
            <input name="duration" placeholder="1.5 / 1:30" className="input w-28" required />
            <input name="description" placeholder="What did you do?" className="input flex-1" />
            <label className="flex items-center gap-1 text-sm font-normal"><input type="checkbox" name="billable" defaultChecked /> Billable</label>
            <SubmitButton className="btn-secondary">Log time</SubmitButton>
          </form>
          {invoices.length > 0 && (
            <TableCard title="Invoices">
              <table className="table"><tbody>{invoices.map((i) => (
                <tr key={i.id}><td><Link href={`/invoices/${i.id}`}>{i.number}</Link></td><td><Badge>{i.status}</Badge></td><td className="text-right">{money(i.totalCents)}</td></tr>
              ))}</tbody></table>
            </TableCard>
          )}
        </div>
        <div className="space-y-6">
          <Card title="Project details">
            <form action={updateProject.bind(null, p.id)} className="space-y-3">
              <ProjectFields p={p} clients={clients} />
              <SubmitButton>Save</SubmitButton>
            </form>
          </Card>
          <form action={deleteProject.bind(null, p.id)}>
            <SubmitButton className="btn-danger" confirm="Delete this project with its tasks and time entries?">Delete project</SubmitButton>
          </form>
        </div>
      </div>
    </>
  );
}

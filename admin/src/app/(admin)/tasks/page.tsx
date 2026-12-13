import { and, asc, eq, ne } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";
import { BusinessSelect, Card, PageHeader, TableCard, Options } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import Link from "next/link";
import { createTask } from "../projects/actions";
import { TaskList } from "../projects/task-list";

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  const { businesses, current, byId } = await getScope();
  const rows = await db
    .select({ t: schema.tasks, projectName: schema.projects.name })
    .from(schema.tasks)
    .leftJoin(schema.projects, eq(schema.projects.id, schema.tasks.projectId))
    .where(and(scoped(schema.tasks.businessId, current), show === "done" ? eq(schema.tasks.status, "done") : ne(schema.tasks.status, "done")))
    .orderBy(asc(schema.tasks.dueDate));
  // Undated tasks after dated ones.
  rows.sort((a, b) => (a.t.dueDate ?? "9999").localeCompare(b.t.dueDate ?? "9999"));
  const projects = await db.select({ id: schema.projects.id, name: schema.projects.name }).from(schema.projects)
    .where(and(scoped(schema.projects.businessId, current), eq(schema.projects.status, "active")));

  return (
    <>
      <PageHeader title="Tasks" actions={
        <Link href={show === "done" ? "/tasks" : "/tasks?show=done"} className="btn-secondary">{show === "done" ? "Show open" : "Show completed"}</Link>
      } />
      <Card className="mb-6">
        <form action={createTask} className="flex flex-wrap gap-2">
          <input name="title" placeholder="New task" className="input min-w-60 flex-1" required />
          <div className="w-48"><BusinessSelect businesses={businesses} current={current} /></div>
          <select name="projectId" className="input w-48"><Options items={projects} empty="No project" /></select>
          <input type="date" name="dueDate" className="input w-40" />
          <select name="priority" className="input w-28" defaultValue="normal"><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select>
          <SubmitButton>Add</SubmitButton>
        </form>
      </Card>
      <TableCard empty={rows.length === 0 && "Nothing here. Nice."}>
        <TaskList tasks={rows.map((r) => ({ ...r.t, projectName: r.projectName }))} project biz={byId} />
      </TableCard>
    </>
  );
}

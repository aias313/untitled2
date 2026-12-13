import Link from "next/link";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";
import { fmtDate, hours, money } from "@/lib/util";
import { Badge, BizDot, BusinessSelect, Card, Field, PageHeader, TableCard } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { createProject } from "./actions";
import { ProjectFields } from "./project-fields";

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "active" } = await searchParams;
  const { businesses, current, byId } = await getScope();
  const mins = sql<number>`coalesce((select sum(minutes) from time_entries t where t.project_id = ${schema.projects.id}), 0)`;
  const unbilled = sql<number>`coalesce((select sum(minutes) from time_entries t where t.project_id = ${schema.projects.id} and t.billable = 1 and t.invoice_id is null), 0)`;
  const openTasks = sql<number>`(select count(*) from tasks k where k.project_id = ${schema.projects.id} and k.status != 'done')`;
  const rows = await db
    .select({ p: schema.projects, client: schema.clients.name, mins, unbilled, openTasks })
    .from(schema.projects)
    .leftJoin(schema.clients, eq(schema.clients.id, schema.projects.clientId))
    .where(and(scoped(schema.projects.businessId, current), status === "all" ? undefined : eq(schema.projects.status, status as "active")))
    .orderBy(desc(schema.projects.createdAt));
  const clients = await db.select({ id: schema.clients.id, name: schema.clients.name }).from(schema.clients).where(scoped(schema.clients.businessId, current));

  return (
    <>
      <PageHeader title="Projects" />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-3">
          <div className="flex gap-2 text-sm">
            {["active", "on_hold", "completed", "all"].map((s) => (
              <Link key={s} href={`/projects?status=${s}`} className={s === status ? "btn btn-sm" : "btn-secondary btn-sm"}>{s.replace("_", " ")}</Link>
            ))}
          </div>
          <TableCard empty={rows.length === 0 && "No projects here."}>
            <table className="table">
              <thead><tr><th>Project</th><th>Business</th><th>Tasks</th><th>Hours</th><th>Unbilled</th><th>Due</th></tr></thead>
              <tbody>{rows.map(({ p, client, mins, unbilled, openTasks }) => (
                <tr key={p.id}>
                  <td><Link href={`/projects/${p.id}`}>{p.name}</Link><div className="text-xs text-muted">{client ?? "Internal"} · {p.billingType}</div></td>
                  <td><BizDot biz={byId.get(p.businessId)} /></td>
                  <td>{openTasks} open</td>
                  <td>{hours(mins)}</td>
                  <td>{unbilled ? <>{hours(unbilled)}h <span className="text-muted">({money(Math.round((unbilled / 60) * p.hourlyRateCents))})</span></> : "—"}</td>
                  <td>{fmtDate(p.dueDate)} {p.status !== "active" && <Badge>{p.status}</Badge>}</td>
                </tr>
              ))}</tbody>
            </table>
          </TableCard>
        </div>
        <Card title="New project">
          <form action={createProject} className="space-y-3">
            <Field label="Business"><BusinessSelect businesses={businesses} current={current} /></Field>
            <ProjectFields clients={clients} />
            <SubmitButton>Create project</SubmitButton>
          </form>
        </Card>
      </div>
    </>
  );
}

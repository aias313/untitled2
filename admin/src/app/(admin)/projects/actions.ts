"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/lib/db";
import { invoiceUnbilledTime } from "@/lib/invoicing";
import { num, req, str, toCents, today } from "@/lib/util";

function fields(fd: FormData) {
  return {
    name: req(fd, "name"),
    clientId: num(fd, "clientId"),
    status: (str(fd, "status") ?? "active") as "active",
    billingType: (str(fd, "billingType") ?? "hourly") as "hourly",
    hourlyRateCents: toCents(fd.get("hourlyRate")),
    budgetCents: toCents(fd.get("budget")),
    startDate: str(fd, "startDate"),
    dueDate: str(fd, "dueDate"),
    description: str(fd, "description"),
  };
}

export async function createProject(fd: FormData) {
  const [p] = await db.insert(schema.projects).values({ businessId: Number(req(fd, "businessId")), ...fields(fd) }).returning();
  redirect(`/projects/${p.id}`);
}

export async function updateProject(id: number, fd: FormData) {
  await db.update(schema.projects).set(fields(fd)).where(eq(schema.projects.id, id));
  revalidatePath(`/projects/${id}`);
}

export async function deleteProject(id: number) {
  await db.delete(schema.projects).where(eq(schema.projects.id, id));
  redirect("/projects");
}

export async function invoiceProjectTime(id: number) {
  const inv = await invoiceUnbilledTime(id);
  redirect(`/invoices/${inv.id}`);
}

// ----- tasks -----

export async function createTask(fd: FormData) {
  const projectId = num(fd, "projectId");
  let businessId = num(fd, "businessId");
  if (projectId) businessId = (await db.select().from(schema.projects).where(eq(schema.projects.id, projectId)))[0].businessId;
  await db.insert(schema.tasks).values({
    businessId: businessId!,
    projectId,
    title: req(fd, "title"),
    priority: (str(fd, "priority") ?? "normal") as "normal",
    dueDate: str(fd, "dueDate"),
    notes: str(fd, "notes"),
  });
  revalidatePath("/tasks");
  if (projectId) revalidatePath(`/projects/${projectId}`);
}

export async function setTaskStatus(id: number, fd: FormData) {
  const status = req(fd, "status") as "todo" | "doing" | "done";
  await db.update(schema.tasks).set({ status, completedAt: status === "done" ? today() : null }).where(eq(schema.tasks.id, id));
  revalidatePath("/tasks");
  revalidatePath("/projects/[id]", "page");
  revalidatePath("/");
}

export async function deleteTask(id: number) {
  await db.delete(schema.tasks).where(eq(schema.tasks.id, id));
  revalidatePath("/tasks");
  revalidatePath("/projects/[id]", "page");
}

// ----- time -----

/** Accepts "1.5", "1:30", "90m" or "2h". */
function parseDuration(v: string) {
  const s = v.trim().toLowerCase();
  if (s.includes(":")) { const [h, m] = s.split(":").map(Number); return h * 60 + (m || 0); }
  if (s.endsWith("m")) return Math.round(Number(s.slice(0, -1)));
  return Math.round(Number(s.replace(/h$/, "")) * 60);
}

export async function logTime(fd: FormData) {
  const projectId = Number(req(fd, "projectId"));
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId));
  const minutes = parseDuration(req(fd, "duration"));
  if (!Number.isFinite(minutes) || minutes <= 0) throw new Error("Enter a duration like 1.5, 1:30 or 90m");
  await db.insert(schema.timeEntries).values({
    businessId: p.businessId,
    projectId,
    date: str(fd, "date") ?? today(),
    minutes,
    description: str(fd, "description"),
    billable: fd.get("billable") === "on",
  });
  revalidatePath("/time");
  revalidatePath(`/projects/${projectId}`);
}

export async function deleteTime(id: number) {
  await db.delete(schema.timeEntries).where(eq(schema.timeEntries.id, id));
  revalidatePath("/time");
  revalidatePath("/projects/[id]", "page");
}

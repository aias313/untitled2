"use server";

import { and, eq, like, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/lib/db";
import { dispatchQueued, preflight, queueCampaign, sendTest } from "@/lib/campaigns";
import { num, req, str, zonedInputToIso } from "@/lib/util";

// ----- campaigns -----

export async function createCampaign(fd: FormData) {
  const businessId = Number(req(fd, "businessId"));
  const templateId = num(fd, "templateId");
  const tpl = templateId ? (await db.select().from(schema.emailTemplates).where(eq(schema.emailTemplates.id, templateId)))[0] : null;
  const [c] = await db.insert(schema.campaigns).values({
    businessId,
    name: req(fd, "name"),
    listId: num(fd, "listId"),
    subject: tpl?.subject ?? "",
    html: tpl?.html ?? "",
  }).returning();
  redirect(`/email/${c.id}`);
}

async function editable(id: number) {
  const [c] = await db.select().from(schema.campaigns).where(eq(schema.campaigns.id, id));
  if (c.status === "sending" || c.status === "sent") throw new Error("This campaign has already been sent");
  return c;
}

export async function saveCampaign(id: number, fd: FormData) {
  await editable(id);
  await db.update(schema.campaigns).set({
    name: req(fd, "name"),
    subject: str(fd, "subject") ?? "",
    previewText: str(fd, "previewText"),
    fromName: str(fd, "fromName"),
    fromEmail: str(fd, "fromEmail"),
    replyTo: str(fd, "replyTo"),
    listId: num(fd, "listId"),
    html: String(fd.get("html") ?? ""),
    // Any edit unschedules and invalidates the earlier test send.
    status: "draft",
    scheduledAt: null,
    updatedAt: sql`(datetime('now'))`,
  }).where(eq(schema.campaigns.id, id));
  revalidatePath(`/email/${id}`);
}

export async function testCampaign(id: number, fd: FormData) {
  await editable(id);
  await sendTest(id, req(fd, "to"));
  revalidatePath(`/email/${id}`);
}

async function confirmReady(id: number, fd: FormData) {
  if (fd.get("confirm") !== "on") throw new Error("Tick the confirmation box first");
  const [row] = await db.select({ c: schema.campaigns, b: schema.businesses }).from(schema.campaigns)
    .innerJoin(schema.businesses, eq(schema.businesses.id, schema.campaigns.businessId)).where(eq(schema.campaigns.id, id));
  const { ready } = await preflight(row.c, row.b);
  if (!ready) throw new Error("Pre-send checks have not all passed");
}

export async function sendCampaign(id: number, fd: FormData) {
  await editable(id);
  await confirmReady(id, fd);
  await queueCampaign(id);
  await dispatchQueued(50); // first batch now; the cron job sends the rest
  revalidatePath(`/email/${id}`);
}

export async function scheduleCampaign(id: number, fd: FormData) {
  await editable(id);
  await confirmReady(id, fd);
  const at = zonedInputToIso(req(fd, "scheduledAt"));
  if (at <= new Date().toISOString()) throw new Error("Pick a time in the future");
  await db.update(schema.campaigns).set({ status: "scheduled", scheduledAt: at }).where(eq(schema.campaigns.id, id));
  revalidatePath(`/email/${id}`);
}

export async function unscheduleCampaign(id: number) {
  await db.update(schema.campaigns).set({ status: "draft", scheduledAt: null }).where(and(eq(schema.campaigns.id, id), eq(schema.campaigns.status, "scheduled")));
  revalidatePath(`/email/${id}`);
}

export async function duplicateCampaign(id: number) {
  const [c] = await db.select().from(schema.campaigns).where(eq(schema.campaigns.id, id));
  const [n] = await db.insert(schema.campaigns).values({
    businessId: c.businessId, name: `${c.name} (copy)`, subject: c.subject, previewText: c.previewText,
    fromName: c.fromName, fromEmail: c.fromEmail, replyTo: c.replyTo, listId: c.listId, html: c.html,
  }).returning();
  redirect(`/email/${n.id}`);
}

export async function deleteCampaign(id: number) {
  await editable(id);
  await db.delete(schema.campaigns).where(eq(schema.campaigns.id, id));
  redirect("/email");
}

// ----- lists -----

export async function createList(fd: FormData) {
  const [l] = await db.insert(schema.emailLists).values({
    businessId: Number(req(fd, "businessId")), name: req(fd, "name"), description: str(fd, "description"),
  }).returning();
  redirect(`/email/lists/${l.id}`);
}

export async function updateList(id: number, fd: FormData) {
  await db.update(schema.emailLists).set({ name: req(fd, "name"), description: str(fd, "description") }).where(eq(schema.emailLists.id, id));
  revalidatePath(`/email/lists/${id}`);
}

export async function deleteList(id: number) {
  await db.delete(schema.emailLists).where(eq(schema.emailLists.id, id));
  redirect("/email/lists");
}

/** Add contacts of the list's business by tag, or by pasted emails (one per line; must already be contacts). */
export async function addMembers(listId: number, fd: FormData) {
  const [list] = await db.select().from(schema.emailLists).where(eq(schema.emailLists.id, listId));
  const tag = str(fd, "tag")?.toLowerCase();
  const emails = (str(fd, "emails") ?? "").split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter((e) => e.includes("@"));
  const ids = new Set<number>();
  if (tag) {
    const rows = await db.select({ id: schema.contacts.id }).from(schema.contacts)
      .where(and(eq(schema.contacts.businessId, list.businessId), like(sql`',' || ${schema.contacts.tags} || ','`, `%,${tag},%`)));
    rows.forEach((r) => ids.add(r.id));
  }
  if (emails.length) {
    const rows = await db.select({ id: schema.contacts.id, email: schema.contacts.email }).from(schema.contacts).where(eq(schema.contacts.businessId, list.businessId));
    rows.filter((r) => r.email && emails.includes(r.email)).forEach((r) => ids.add(r.id));
  }
  for (const contactId of ids) await db.insert(schema.listMembers).values({ listId, contactId }).onConflictDoNothing();
  redirect(`/email/lists/${listId}?added=${ids.size}`);
}

export async function removeMember(listId: number, contactId: number) {
  await db.delete(schema.listMembers).where(and(eq(schema.listMembers.listId, listId), eq(schema.listMembers.contactId, contactId)));
  revalidatePath(`/email/lists/${listId}`);
}

// ----- templates -----

export async function createTemplate(fd: FormData) {
  const [t] = await db.insert(schema.emailTemplates).values({
    businessId: Number(req(fd, "businessId")), name: req(fd, "name"), subject: str(fd, "subject"), html: String(fd.get("html") ?? ""),
  }).returning();
  redirect(`/email/templates/${t.id}`);
}

export async function updateTemplate(id: number, fd: FormData) {
  await db.update(schema.emailTemplates).set({ name: req(fd, "name"), subject: str(fd, "subject"), html: String(fd.get("html") ?? "") }).where(eq(schema.emailTemplates.id, id));
  revalidatePath(`/email/templates/${id}`);
}

export async function deleteTemplate(id: number) {
  await db.delete(schema.emailTemplates).where(eq(schema.emailTemplates.id, id));
  redirect("/email/templates");
}

"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/lib/db";
import { CONSENT_TYPES } from "@/lib/schema";
import { parseCsv, pick } from "@/lib/csv";
import { num, req, str, today, token } from "@/lib/util";

type Consent = (typeof CONSENT_TYPES)[number];

function fields(fd: FormData) {
  const tags = (str(fd, "tags") ?? "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean).join(",");
  return {
    firstName: str(fd, "firstName"),
    lastName: str(fd, "lastName"),
    email: str(fd, "email")?.toLowerCase() ?? null,
    phone: str(fd, "phone"),
    title: str(fd, "title"),
    clientId: num(fd, "clientId"),
    tags,
    consentType: (str(fd, "consentType") ?? "none") as Consent,
    consentDate: str(fd, "consentDate"),
    consentSource: str(fd, "consentSource"),
    lastContact: str(fd, "lastContact"),
    notes: str(fd, "notes"),
  };
}

export async function createContact(fd: FormData) {
  const f = fields(fd);
  if (f.consentType !== "none" && !f.consentDate) f.consentDate = today();
  const [c] = await db.insert(schema.contacts).values({ businessId: Number(req(fd, "businessId")), token: token(), ...f }).returning();
  const listId = num(fd, "listId");
  if (listId) await db.insert(schema.listMembers).values({ listId, contactId: c.id }).onConflictDoNothing();
  redirect(`/contacts/${c.id}`);
}

export async function updateContact(id: number, fd: FormData) {
  await db.update(schema.contacts).set(fields(fd)).where(eq(schema.contacts.id, id));
  revalidatePath(`/contacts/${id}`);
}

export async function setSubscribed(id: number, subscribed: boolean) {
  await db
    .update(schema.contacts)
    .set({ unsubscribed: !subscribed, unsubscribedAt: subscribed ? null : new Date().toISOString() })
    .where(eq(schema.contacts.id, id));
  revalidatePath(`/contacts/${id}`);
}

export async function deleteContact(id: number) {
  await db.delete(schema.contacts).where(eq(schema.contacts.id, id));
  redirect("/contacts");
}

export async function addToList(contactId: number, fd: FormData) {
  const listId = num(fd, "listId");
  if (listId) await db.insert(schema.listMembers).values({ listId, contactId }).onConflictDoNothing();
  revalidatePath(`/contacts/${contactId}`);
}

export async function removeFromList(contactId: number, listId: number) {
  await db.delete(schema.listMembers).where(and(eq(schema.listMembers.listId, listId), eq(schema.listMembers.contactId, contactId)));
  revalidatePath(`/contacts/${contactId}`);
}

/**
 * Import contacts from a CSV (Brevo, Bonsai, Mailchimp, Google exports all work).
 * Recognised columns: email, first name/firstname/prenom, last name/lastname/nom, phone/sms, company, title/job title, tags.
 * Existing contacts in the same business are matched by email and updated, never duplicated.
 */
export async function importContacts(fd: FormData) {
  const businessId = Number(req(fd, "businessId"));
  const file = fd.get("file") as File | null;
  if (!file || file.size === 0) throw new Error("Choose a CSV file");
  const consentType = (str(fd, "consentType") ?? "none") as Consent;
  const consentDate = str(fd, "consentDate") ?? today();
  const consentSource = str(fd, "consentSource");
  const listId = num(fd, "listId");
  const extraTags = (str(fd, "tags") ?? "").toLowerCase();
  const rows = parseCsv(await file.text());
  const existing = await db.select().from(schema.contacts).where(eq(schema.contacts.businessId, businessId));
  const byEmail = new Map(existing.filter((c) => c.email).map((c) => [c.email!.toLowerCase(), c]));
  let created = 0, updated = 0, skipped = 0;
  for (const r of rows) {
    const email = pick(r, "email", "email address", "e-mail", "courriel").toLowerCase();
    if (!email || !email.includes("@")) { skipped++; continue; }
    const tags = [pick(r, "tags", "tag"), extraTags].join(",").split(/[,;|]/).map((t) => t.trim().toLowerCase()).filter(Boolean);
    const data = {
      firstName: pick(r, "first name", "firstname", "first_name", "prenom", "given name") || null,
      lastName: pick(r, "last name", "lastname", "last_name", "nom", "family name") || null,
      phone: pick(r, "phone", "sms", "mobile", "phone number") || null,
      title: pick(r, "title", "job title", "job_title") || null,
    };
    let contactId: number;
    const found = byEmail.get(email);
    if (found) {
      const mergedTags = Array.from(new Set([...found.tags.split(",").filter(Boolean), ...tags])).join(",");
      await db.update(schema.contacts).set({
        firstName: found.firstName ?? data.firstName, lastName: found.lastName ?? data.lastName,
        phone: found.phone ?? data.phone, title: found.title ?? data.title, tags: mergedTags,
        ...(found.consentType === "none" && consentType !== "none" ? { consentType, consentDate, consentSource } : {}),
      }).where(eq(schema.contacts.id, found.id));
      contactId = found.id;
      updated++;
    } else {
      const [c] = await db.insert(schema.contacts).values({
        businessId, email, token: token(), tags: Array.from(new Set(tags)).join(","), ...data,
        consentType, consentDate: consentType === "none" ? null : consentDate, consentSource,
      }).returning();
      byEmail.set(email, c);
      contactId = c.id;
      created++;
    }
    if (listId) await db.insert(schema.listMembers).values({ listId, contactId }).onConflictDoNothing();
  }
  redirect(`/contacts?imported=${created}&updated=${updated}&skipped=${skipped}`);
}

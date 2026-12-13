"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/lib/db";
import { createInvoice, recalcInvoice } from "@/lib/invoicing";
import { num, req, str, toCents, today, token } from "@/lib/util";

// ----- events -----

function eventFields(fd: FormData) {
  return {
    name: req(fd, "name"), date: req(fd, "date"), startTime: str(fd, "startTime"), venue: str(fd, "venue"),
    description: str(fd, "description"), capacity: num(fd, "capacity"), ticketPriceCents: toCents(fd.get("ticketPrice")),
    status: (str(fd, "status") ?? "planning") as "planning",
  };
}

export async function createEvent(fd: FormData) {
  const [e] = await db.insert(schema.events).values({ businessId: Number(req(fd, "businessId")), ...eventFields(fd) }).returning();
  redirect(`/events/${e.id}`);
}

export async function updateEvent(id: number, fd: FormData) {
  await db.update(schema.events).set(eventFields(fd)).where(eq(schema.events.id, id));
  revalidatePath(`/events/${id}`);
}

export async function deleteEvent(id: number) {
  await db.delete(schema.events).where(eq(schema.events.id, id));
  redirect("/events");
}

/** Register by email: reuses the contact if it exists in this business, otherwise creates one (consent: inquiry). */
export async function register(eventId: number, fd: FormData) {
  const [ev] = await db.select().from(schema.events).where(eq(schema.events.id, eventId));
  const email = req(fd, "email").toLowerCase();
  let [contact] = await db.select().from(schema.contacts).where(and(eq(schema.contacts.businessId, ev.businessId), eq(schema.contacts.email, email)));
  if (!contact) {
    [contact] = await db.insert(schema.contacts).values({
      businessId: ev.businessId, email, firstName: str(fd, "firstName"), lastName: str(fd, "lastName"), token: token(),
      tags: "event", consentType: fd.get("optIn") === "on" ? "express" : "implied_inquiry", consentDate: today(), consentSource: `Registered for ${ev.name}`,
    }).returning();
  }
  await db.insert(schema.registrations).values({ eventId, contactId: contact.id, paid: fd.get("paid") === "on" }).onConflictDoNothing();
  revalidatePath(`/events/${eventId}`);
}

export async function setRegistration(id: number, eventId: number, fd: FormData) {
  await db.update(schema.registrations).set({
    status: req(fd, "status") as "registered", paid: fd.get("paid") === "on",
  }).where(eq(schema.registrations.id, id));
  revalidatePath(`/events/${eventId}`);
}

export async function removeRegistration(id: number, eventId: number) {
  await db.delete(schema.registrations).where(eq(schema.registrations.id, id));
  revalidatePath(`/events/${eventId}`);
}

/** Put everyone registered for the event on an email list (created if needed), for follow-ups. */
export async function attendeesToList(eventId: number) {
  const [ev] = await db.select().from(schema.events).where(eq(schema.events.id, eventId));
  const name = `Event: ${ev.name}`;
  let [list] = await db.select().from(schema.emailLists).where(and(eq(schema.emailLists.businessId, ev.businessId), eq(schema.emailLists.name, name)));
  if (!list) [list] = await db.insert(schema.emailLists).values({ businessId: ev.businessId, name, description: `Registrants for ${ev.name} (${ev.date})` }).returning();
  const regs = await db.select().from(schema.registrations).where(eq(schema.registrations.eventId, eventId));
  for (const r of regs) await db.insert(schema.listMembers).values({ listId: list.id, contactId: r.contactId }).onConflictDoNothing();
  redirect(`/email/lists/${list.id}?added=${regs.length}`);
}

// ----- memberships -----

export async function addMembership(fd: FormData) {
  const businessId = Number(req(fd, "businessId"));
  const email = req(fd, "email").toLowerCase();
  let [contact] = await db.select().from(schema.contacts).where(and(eq(schema.contacts.businessId, businessId), eq(schema.contacts.email, email)));
  const start = str(fd, "startDate") ?? today();
  if (!contact) {
    [contact] = await db.insert(schema.contacts).values({
      businessId, email, firstName: str(fd, "firstName"), lastName: str(fd, "lastName"), token: token(),
      tags: "member", consentType: "implied_membership", consentDate: start, consentSource: "Membership",
    }).returning();
  } else {
    const tags = Array.from(new Set([...contact.tags.split(",").filter(Boolean), "member"])).join(",");
    // An active membership renews implied consent (CASL existing relationship).
    await db.update(schema.contacts).set({
      tags, ...(contact.consentType !== "express" ? { consentType: "implied_membership" as const, consentDate: start } : {}),
    }).where(eq(schema.contacts.id, contact.id));
  }
  await db.insert(schema.memberships).values({
    businessId, contactId: contact.id, tier: req(fd, "tier"), startDate: start,
    renewalDate: str(fd, "renewalDate"), amountCents: toCents(fd.get("amount")),
  });
  revalidatePath("/members");
}

export async function setMembershipStatus(id: number, fd: FormData) {
  await db.update(schema.memberships).set({ status: req(fd, "status") as "active" }).where(eq(schema.memberships.id, id));
  revalidatePath("/members");
}

export async function renewMembership(id: number) {
  const [m] = await db.select().from(schema.memberships).where(eq(schema.memberships.id, id));
  const base = m.renewalDate && m.renewalDate > today() ? m.renewalDate : today();
  const next = `${Number(base.slice(0, 4)) + 1}${base.slice(4)}`;
  await db.update(schema.memberships).set({ status: "active", renewalDate: next }).where(eq(schema.memberships.id, id));
  await db.update(schema.contacts).set({ consentDate: today() })
    .where(and(eq(schema.contacts.id, m.contactId), eq(schema.contacts.consentType, "implied_membership")));
  revalidatePath("/members");
}

// ----- sponsors -----

export async function addSponsorship(fd: FormData) {
  await db.insert(schema.sponsorships).values({
    businessId: Number(req(fd, "businessId")), sponsorName: req(fd, "sponsorName"), clientId: num(fd, "clientId"),
    eventId: num(fd, "eventId"), tier: req(fd, "tier"), amountCents: toCents(fd.get("amount")),
    status: (str(fd, "status") ?? "prospect") as "prospect", isPresenting: fd.get("isPresenting") === "on", notes: str(fd, "notes"),
  });
  revalidatePath("/sponsors");
}

export async function setSponsorshipStatus(id: number, fd: FormData) {
  await db.update(schema.sponsorships).set({ status: req(fd, "status") as "prospect" }).where(eq(schema.sponsorships.id, id));
  revalidatePath("/sponsors");
}

export async function deleteSponsorship(id: number) {
  await db.delete(schema.sponsorships).where(eq(schema.sponsorships.id, id));
  revalidatePath("/sponsors");
}

/** Draft an invoice for a sponsorship. Creates the sponsor as a client if it isn't one yet. */
export async function invoiceSponsorship(id: number) {
  const [s] = await db.select().from(schema.sponsorships).where(eq(schema.sponsorships.id, id));
  let clientId = s.clientId;
  if (!clientId) {
    const [c] = await db.insert(schema.clients).values({ businessId: s.businessId, name: s.sponsorName }).returning();
    clientId = c.id;
    await db.update(schema.sponsorships).set({ clientId }).where(eq(schema.sponsorships.id, id));
  }
  const ev = s.eventId ? (await db.select().from(schema.events).where(eq(schema.events.id, s.eventId)))[0] : null;
  const inv = await createInvoice(s.businessId, clientId);
  await db.insert(schema.invoiceItems).values({
    invoiceId: inv.id, description: `${s.tier} sponsorship${ev ? `: ${ev.name} (${ev.date})` : ""}`, quantity: 1,
    unitPriceCents: s.amountCents, amountCents: s.amountCents,
  });
  await recalcInvoice(inv.id);
  await db.update(schema.sponsorships).set({ status: "invoiced" }).where(eq(schema.sponsorships.id, id));
  redirect(`/invoices/${inv.id}`);
}

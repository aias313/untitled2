"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/lib/db";
import { createInvoice, emailInvoice, markInvoicePaid, recalcInvoice } from "@/lib/invoicing";
import { num, req, str, toCents, today } from "@/lib/util";

export async function newInvoice(fd: FormData) {
  const inv = await createInvoice(Number(req(fd, "businessId")), num(fd, "clientId"));
  redirect(`/invoices/${inv.id}`);
}

/** Saves header fields and replaces all line items with the rows in the form. */
export async function saveInvoice(id: number, fd: FormData) {
  await db.update(schema.invoices).set({
    clientId: num(fd, "clientId"),
    number: req(fd, "number"),
    issueDate: req(fd, "issueDate"),
    dueDate: req(fd, "dueDate"),
    taxRate: num(fd, "taxRate") ?? 0,
    notes: str(fd, "notes"),
  }).where(eq(schema.invoices.id, id));
  const desc = fd.getAll("item_desc").map(String);
  const qty = fd.getAll("item_qty").map(String);
  const price = fd.getAll("item_price").map(String);
  await db.delete(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, id));
  let order = 0;
  for (let i = 0; i < desc.length; i++) {
    if (!desc[i].trim()) continue;
    const q = Number(qty[i]) || 1;
    const unit = toCents(price[i]);
    await db.insert(schema.invoiceItems).values({
      invoiceId: id, description: desc[i].trim(), quantity: q, unitPriceCents: unit, amountCents: Math.round(q * unit), sortOrder: order++,
    });
  }
  await recalcInvoice(id);
  revalidatePath(`/invoices/${id}`);
}

export async function sendInvoice(id: number) {
  await emailInvoice(id);
  revalidatePath(`/invoices/${id}`);
}

export async function setInvoiceStatus(id: number, status: "draft" | "sent" | "void") {
  await db.update(schema.invoices).set({ status }).where(eq(schema.invoices.id, id));
  revalidatePath(`/invoices/${id}`);
}

export async function payInvoice(id: number, fd: FormData) {
  await markInvoicePaid(id, str(fd, "paidOn") ?? today(), str(fd, "account"));
  revalidatePath(`/invoices/${id}`);
}

export async function duplicateInvoice(id: number) {
  const [src] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id));
  const items = await db.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, id));
  const inv = await createInvoice(src.businessId, src.clientId, src.projectId);
  for (const it of items) {
    const { id: _id, invoiceId: _inv, ...rest } = it;
    await db.insert(schema.invoiceItems).values({ ...rest, invoiceId: inv.id });
  }
  await db.update(schema.invoices).set({ taxRate: src.taxRate, notes: src.notes }).where(eq(schema.invoices.id, inv.id));
  await recalcInvoice(inv.id);
  redirect(`/invoices/${inv.id}`);
}

export async function deleteInvoice(id: number) {
  await db.update(schema.timeEntries).set({ invoiceId: null }).where(eq(schema.timeEntries.invoiceId, id));
  await db.delete(schema.invoices).where(eq(schema.invoices.id, id));
  redirect("/invoices");
}

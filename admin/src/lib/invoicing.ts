import { and, asc, eq, isNull } from "drizzle-orm";
import { db, schema } from "./db";
import { addDays, appUrl, escapeHtml, money, today, token } from "./util";
import { formatFrom, sendMail } from "./mailer";

export async function recalcInvoice(invoiceId: number) {
  const [inv] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId));
  const items = await db.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, invoiceId));
  const subtotal = items.reduce((s, i) => s + i.amountCents, 0);
  const tax = Math.round((subtotal * inv.taxRate) / 100);
  await db
    .update(schema.invoices)
    .set({ subtotalCents: subtotal, taxCents: tax, totalCents: subtotal + tax })
    .where(eq(schema.invoices.id, invoiceId));
}

/** Create a draft invoice using the business's numbering, tax rate and terms. */
export async function createInvoice(businessId: number, clientId: number | null, projectId: number | null = null) {
  const [biz] = await db.select().from(schema.businesses).where(eq(schema.businesses.id, businessId));
  const issue = today();
  const [inv] = await db
    .insert(schema.invoices)
    .values({
      businessId,
      clientId,
      projectId,
      number: `${biz.invoicePrefix}${biz.nextInvoiceNumber}`,
      issueDate: issue,
      dueDate: addDays(issue, biz.paymentTermsDays),
      currency: biz.currency,
      taxRate: biz.defaultTaxRate,
      notes: biz.invoiceNotes,
      publicToken: token(),
    })
    .returning();
  await db
    .update(schema.businesses)
    .set({ nextInvoiceNumber: biz.nextInvoiceNumber + 1 })
    .where(eq(schema.businesses.id, businessId));
  return inv;
}

/** Turn a project's unbilled billable time into a draft invoice, one line per entry. */
export async function invoiceUnbilledTime(projectId: number) {
  const [project] = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId));
  const entries = await db
    .select()
    .from(schema.timeEntries)
    .where(and(eq(schema.timeEntries.projectId, projectId), eq(schema.timeEntries.billable, true), isNull(schema.timeEntries.invoiceId)))
    .orderBy(asc(schema.timeEntries.date));
  if (entries.length === 0) throw new Error("No unbilled billable time on this project");
  const inv = await createInvoice(project.businessId, project.clientId, project.id);
  let order = 0;
  for (const e of entries) {
    const qty = Math.round((e.minutes / 60) * 100) / 100;
    await db.insert(schema.invoiceItems).values({
      invoiceId: inv.id,
      description: `${e.date} — ${e.description ?? project.name}`,
      quantity: qty,
      unitPriceCents: project.hourlyRateCents,
      amountCents: Math.round(qty * project.hourlyRateCents),
      sortOrder: order++,
    });
    await db.update(schema.timeEntries).set({ invoiceId: inv.id }).where(eq(schema.timeEntries.id, e.id));
  }
  await recalcInvoice(inv.id);
  return inv;
}

async function revenueCategory() {
  const [cat] = await db
    .select()
    .from(schema.categories)
    .where(and(eq(schema.categories.kind, "income"), eq(schema.categories.name, "Sales / Fees")));
  return cat?.id ?? null;
}

/** Mark paid and book the income in the ledger (once). */
export async function markInvoicePaid(invoiceId: number, paidOn = today(), account: string | null = null) {
  const [inv] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId));
  if (inv.status === "paid") return;
  const client = inv.clientId ? (await db.select().from(schema.clients).where(eq(schema.clients.id, inv.clientId)))[0] : null;
  await db.update(schema.invoices).set({ status: "paid", paidAt: paidOn }).where(eq(schema.invoices.id, invoiceId));
  const existing = await db.select().from(schema.transactions).where(eq(schema.transactions.invoiceId, invoiceId));
  if (existing.length === 0) {
    await db.insert(schema.transactions).values({
      businessId: inv.businessId,
      date: paidOn,
      kind: "income",
      description: `Payment for invoice ${inv.number}`,
      payee: client?.name ?? null,
      amountCents: inv.totalCents,
      taxCents: inv.taxCents,
      categoryId: await revenueCategory(),
      account,
      invoiceId,
    });
  }
}

export async function emailInvoice(invoiceId: number) {
  const [row] = await db
    .select({ inv: schema.invoices, biz: schema.businesses, client: schema.clients })
    .from(schema.invoices)
    .innerJoin(schema.businesses, eq(schema.businesses.id, schema.invoices.businessId))
    .leftJoin(schema.clients, eq(schema.clients.id, schema.invoices.clientId))
    .where(eq(schema.invoices.id, invoiceId));
  const { inv, biz, client } = row;
  if (!client?.email) throw new Error("The client has no email address");
  const fromEmail = biz.senderEmail ?? biz.email;
  if (!fromEmail) throw new Error("Set a sender email on the business first");
  const link = `${appUrl()}/i/${inv.publicToken}`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#222;max-width:560px">
<p>Hi ${escapeHtml(client.name)},</p>
<p>Please find invoice <strong>${escapeHtml(inv.number)}</strong> for <strong>${money(inv.totalCents, inv.currency)}</strong>, due ${escapeHtml(inv.dueDate)}.</p>
<p><a href="${link}" style="display:inline-block;background:#111;color:#fff;padding:10px 20px;border-radius:24px;text-decoration:none">View invoice</a></p>
<p>Thank you,<br>${escapeHtml(biz.senderName ?? biz.name)}</p></div>`;
  await sendMail({
    from: formatFrom(biz.senderName ?? biz.name, fromEmail),
    to: client.email,
    replyTo: biz.replyTo ?? fromEmail,
    subject: `Invoice ${inv.number} from ${biz.name}`,
    html,
  });
  await db
    .update(schema.invoices)
    .set({ status: inv.status === "draft" ? "sent" : inv.status, sentAt: new Date().toISOString() })
    .where(eq(schema.invoices.id, invoiceId));
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { mailMode } from "@/lib/mailer";
import { appUrl, centsToInput, fmtDateTime, money, today } from "@/lib/util";
import { Badge, Card, Field, Options, PageHeader } from "@/components/ui";
import { CopyButton, SubmitButton } from "@/components/client";
import { deleteInvoice, duplicateInvoice, payInvoice, saveInvoice, sendInvoice, setInvoiceStatus } from "../actions";

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const [row] = await db
    .select({ inv: schema.invoices, biz: schema.businesses })
    .from(schema.invoices)
    .innerJoin(schema.businesses, eq(schema.businesses.id, schema.invoices.businessId))
    .where(eq(schema.invoices.id, id));
  if (!row) notFound();
  const { inv, biz } = row;
  const [items, clients] = await Promise.all([
    db.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, id)).orderBy(asc(schema.invoiceItems.sortOrder)),
    db.select().from(schema.clients).where(eq(schema.clients.businessId, inv.businessId)),
  ]);
  const client = clients.find((c) => c.id === inv.clientId);
  const blank = Array.from({ length: Math.max(3, 6 - items.length) }, (_, i) => i);
  const publicUrl = `${appUrl()}/i/${inv.publicToken}`;
  const locked = inv.status === "paid" || inv.status === "void";

  return (
    <>
      <PageHeader
        title={`Invoice ${inv.number}`}
        subtitle={<><Badge>{inv.status}</Badge> {biz.name} · {money(inv.totalCents, inv.currency)}{inv.sentAt && ` · emailed ${fmtDateTime(inv.sentAt)}`}</>}
        actions={<>
          <Link href={`/invoices/${id}/print`} className="btn-secondary">Preview / PDF</Link>
          <CopyButton text={publicUrl} label="Copy client link" />
          <form action={duplicateInvoice.bind(null, id)}><SubmitButton className="btn-secondary">Duplicate</SubmitButton></form>
        </>}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Card title="Invoice">
          <form action={saveInvoice.bind(null, id)} className="space-y-4">
            <fieldset disabled={locked} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Client"><select name="clientId" defaultValue={inv.clientId ?? ""} className="input"><Options items={clients} empty="None" /></select></Field>
                <Field label="Number"><input name="number" defaultValue={inv.number} className="input" required /></Field>
                <Field label={`${biz.taxLabel} rate %`}><input name="taxRate" defaultValue={inv.taxRate} className="input" inputMode="decimal" /></Field>
                <Field label="Issue date"><input type="date" name="issueDate" defaultValue={inv.issueDate} className="input" required /></Field>
                <Field label="Due date"><input type="date" name="dueDate" defaultValue={inv.dueDate} className="input" required /></Field>
              </div>
              <div>
                <div className="grid grid-cols-[1fr_80px_120px_110px] gap-2 text-xs font-medium uppercase tracking-wide text-muted">
                  <span>Description</span><span>Qty</span><span>Rate</span><span className="text-right">Amount</span>
                </div>
                {items.map((it) => (
                  <div key={it.id} className="mt-2 grid grid-cols-[1fr_80px_120px_110px] gap-2">
                    <textarea name="item_desc" defaultValue={it.description} rows={1} className="input" />
                    <input name="item_qty" defaultValue={it.quantity} className="input" inputMode="decimal" />
                    <input name="item_price" defaultValue={centsToInput(it.unitPriceCents)} className="input" inputMode="decimal" />
                    <div className="py-2 text-right text-sm">{money(it.amountCents, inv.currency)}</div>
                  </div>
                ))}
                {!locked && blank.map((i) => (
                  <div key={`b${i}`} className="mt-2 grid grid-cols-[1fr_80px_120px_110px] gap-2">
                    <textarea name="item_desc" rows={1} className="input" placeholder={i === 0 ? "Add a line…" : ""} />
                    <input name="item_qty" defaultValue="1" className="input" inputMode="decimal" />
                    <input name="item_price" className="input" inputMode="decimal" placeholder="0.00" />
                    <div />
                  </div>
                ))}
                <p className="mt-2 text-xs text-muted">Clear a description to remove its line.</p>
              </div>
              <div className="ml-auto w-64 space-y-1 text-sm">
                <div className="flex justify-between"><span className="text-muted">Subtotal</span><span>{money(inv.subtotalCents, inv.currency)}</span></div>
                <div className="flex justify-between"><span className="text-muted">{biz.taxLabel}</span><span>{money(inv.taxCents, inv.currency)}</span></div>
                <div className="flex justify-between font-semibold"><span>Total</span><span>{money(inv.totalCents, inv.currency)}</span></div>
              </div>
              <Field label="Notes / payment instructions"><textarea name="notes" defaultValue={inv.notes ?? ""} rows={3} className="input" /></Field>
              {!locked && <SubmitButton>Save invoice</SubmitButton>}
            </fieldset>
          </form>
        </Card>
        <div className="space-y-4">
          {inv.status !== "paid" && inv.status !== "void" && (
            <Card title="Send">
              <p className="mb-3 text-sm text-muted">
                {client?.email ? <>Emails a link to <strong>{client.email}</strong>.</> : "The client has no billing email."}
                {mailMode() === "log" && " (SMTP not configured: the email is only logged.)"}
              </p>
              <div className="flex flex-wrap gap-2">
                {client?.email && <form action={sendInvoice.bind(null, id)}><SubmitButton confirm={`Email invoice ${inv.number} to ${client.email}?`}>Email invoice</SubmitButton></form>}
                {inv.status === "draft" && <form action={setInvoiceStatus.bind(null, id, "sent")}><SubmitButton className="btn-secondary">Mark as sent</SubmitButton></form>}
              </div>
            </Card>
          )}
          {inv.status !== "paid" && inv.status !== "void" && (
            <Card title="Record payment">
              <form action={payInvoice.bind(null, id)} className="space-y-3">
                <Field label="Paid on"><input type="date" name="paidOn" defaultValue={today()} className="input" /></Field>
                <Field label="Into account"><input name="account" placeholder="e.g. RBC Business" className="input" /></Field>
                <SubmitButton>Mark paid</SubmitButton>
                <p className="text-xs text-muted">Books the income and {biz.taxLabel} collected in Transactions.</p>
              </form>
            </Card>
          )}
          <Card title="Status">
            <div className="flex flex-wrap gap-2">
              {inv.status !== "void" && inv.status !== "paid" && <form action={setInvoiceStatus.bind(null, id, "void")}><SubmitButton className="btn-secondary btn-sm" confirm="Void this invoice?">Void</SubmitButton></form>}
              {inv.status !== "draft" && inv.status !== "paid" && <form action={setInvoiceStatus.bind(null, id, "draft")}><SubmitButton className="btn-secondary btn-sm">Back to draft</SubmitButton></form>}
              {inv.status !== "paid" && <form action={deleteInvoice.bind(null, id)}><SubmitButton className="btn-danger btn-sm" confirm="Delete this invoice permanently?">Delete</SubmitButton></form>}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { InvoiceDocument } from "@/components/invoice-document";
import { PrintButton } from "@/components/client";

export const dynamic = "force-dynamic";

/** Client-facing, read-only invoice. Reachable only with the unguessable token; drafts are not shown. */
export default async function PublicInvoice({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [row] = await db
    .select({ inv: schema.invoices, biz: schema.businesses, client: schema.clients })
    .from(schema.invoices)
    .innerJoin(schema.businesses, eq(schema.businesses.id, schema.invoices.businessId))
    .leftJoin(schema.clients, eq(schema.clients.id, schema.invoices.clientId))
    .where(eq(schema.invoices.publicToken, token));
  if (!row || row.inv.status === "draft") notFound();
  const items = await db.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, row.inv.id)).orderBy(asc(schema.invoiceItems.sortOrder));
  return (
    <main className="px-4 py-8">
      <div className="mx-auto mb-4 flex max-w-3xl justify-end print:hidden"><PrintButton /></div>
      <InvoiceDocument biz={row.biz} inv={row.inv} items={items} client={row.client} />
    </main>
  );
}

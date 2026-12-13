import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { InvoiceDocument } from "@/components/invoice-document";
import { PrintButton } from "@/components/client";

export default async function PrintInvoice({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const [row] = await db
    .select({ inv: schema.invoices, biz: schema.businesses, client: schema.clients })
    .from(schema.invoices)
    .innerJoin(schema.businesses, eq(schema.businesses.id, schema.invoices.businessId))
    .leftJoin(schema.clients, eq(schema.clients.id, schema.invoices.clientId))
    .where(eq(schema.invoices.id, id));
  if (!row) notFound();
  const items = await db.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, id)).orderBy(asc(schema.invoiceItems.sortOrder));
  return (
    <>
      <div className="mb-4 flex gap-2 print:hidden">
        <Link href={`/invoices/${id}`} className="btn-secondary">Back</Link>
        <PrintButton />
      </div>
      <InvoiceDocument biz={row.biz} inv={row.inv} items={items} client={row.client} />
    </>
  );
}

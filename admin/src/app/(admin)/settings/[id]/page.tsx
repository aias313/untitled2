import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { Card, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { deleteBusiness, updateBusiness } from "../actions";
import { BusinessFields } from "../business-fields";

export default async function BusinessSettings({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const [b] = await db.select().from(schema.businesses).where(eq(schema.businesses.id, id));
  if (!b) notFound();
  return (
    <>
      <PageHeader title={b.name} />
      <Card><form action={updateBusiness.bind(null, id)} className="space-y-4"><BusinessFields b={b} /><SubmitButton>Save</SubmitButton></form></Card>
      <form action={deleteBusiness.bind(null, id)} className="mt-6">
        <SubmitButton className="btn-danger" confirm={`Delete ${b.name} and EVERYTHING in it (clients, invoices, transactions, contacts…)? This cannot be undone.`}>Delete business and all its data</SubmitButton>
      </form>
    </>
  );
}

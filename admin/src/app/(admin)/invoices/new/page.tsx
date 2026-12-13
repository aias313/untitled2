import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";
import { BusinessSelect, Card, Field, Options, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { newInvoice } from "../actions";

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const { client } = await searchParams;
  const { businesses, current, byId } = await getScope();
  const clients = await db.select().from(schema.clients).where(scoped(schema.clients.businessId, current));
  const preset = clients.find((c) => String(c.id) === client);
  return (
    <>
      <PageHeader title="New invoice" subtitle="Numbering, tax rate and payment terms come from the business settings." />
      <Card className="max-w-md">
        <form action={newInvoice} className="space-y-3">
          <Field label="Business"><BusinessSelect businesses={businesses} current={preset ? byId.get(preset.businessId)! : current} /></Field>
          <Field label="Client">
            <select name="clientId" className="input" defaultValue={client ?? ""}>
              <Options items={clients.map((c) => ({ id: c.id, name: `${c.name} (${byId.get(c.businessId)?.shortName})` }))} empty="Choose…" />
            </select>
          </Field>
          <SubmitButton>Create draft</SubmitButton>
        </form>
      </Card>
    </>
  );
}

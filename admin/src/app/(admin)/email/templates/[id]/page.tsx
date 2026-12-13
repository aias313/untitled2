import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { Card, Field, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { HtmlEditor } from "@/components/html-editor";
import { deleteTemplate, updateTemplate } from "../../actions";

export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const [t] = await db.select().from(schema.emailTemplates).where(eq(schema.emailTemplates.id, id));
  if (!t) notFound();
  return (
    <>
      <PageHeader title={t.name} />
      <Card>
        <form action={updateTemplate.bind(null, id)} className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Name"><input name="name" defaultValue={t.name} className="input" required /></Field>
            <Field label="Default subject"><input name="subject" defaultValue={t.subject ?? ""} className="input" /></Field>
          </div>
          <HtmlEditor name="html" defaultValue={t.html} />
          <SubmitButton>Save template</SubmitButton>
        </form>
      </Card>
      <form action={deleteTemplate.bind(null, id)} className="mt-4"><SubmitButton className="btn-danger" confirm="Delete this template?">Delete template</SubmitButton></form>
    </>
  );
}

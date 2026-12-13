import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { DEAL_STAGES } from "@/lib/schema";
import { getScope, scoped } from "@/lib/scope";
import { centsToInput, fmtDate, money, today } from "@/lib/util";
import { BizDot, BusinessSelect, Card, Field, Options, PageHeader, Stat } from "@/components/ui";
import { AutoSubmitSelect, SubmitButton } from "@/components/client";
import { createDeal, deleteDeal, moveDeal, updateDeal } from "./actions";

export default async function DealsPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  const { businesses, current, byId } = await getScope();
  const rows = await db
    .select({ d: schema.deals, client: schema.clients.name })
    .from(schema.deals)
    .leftJoin(schema.clients, eq(schema.clients.id, schema.deals.clientId))
    .where(scoped(schema.deals.businessId, current))
    .orderBy(asc(schema.deals.expectedClose));
  const clients = await db.select({ id: schema.clients.id, name: schema.clients.name }).from(schema.clients).where(scoped(schema.clients.businessId, current));
  const open = rows.filter((r) => !["won", "lost"].includes(r.d.stage));
  const soon = open.filter((r) => r.d.expectedClose && r.d.expectedClose <= today().slice(0, 8) + "31");
  const editing = rows.find((r) => String(r.d.id) === edit)?.d;

  return (
    <>
      <PageHeader title="Pipeline" subtitle="Deals and proposals in progress." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Open pipeline" value={money(open.reduce((s, r) => s + r.d.valueCents, 0))} hint={`${open.length} deals`} />
        <Stat label="Closing this month" value={soon.length} />
        <Stat label="Won (all time)" value={money(rows.filter((r) => r.d.stage === "won").reduce((s, r) => s + r.d.valueCents, 0))} />
      </div>
      <div className="mb-6 grid gap-3 overflow-x-auto md:grid-cols-5">
        {DEAL_STAGES.map((stage) => {
          const col = rows.filter((r) => r.d.stage === stage);
          return (
            <div key={stage} className="min-w-48 rounded-lg bg-white/60 p-2 ring-1 ring-line">
              <div className="mb-2 flex justify-between px-1 text-xs font-semibold uppercase tracking-wide text-muted">
                <span>{stage}</span><span>{money(col.reduce((s, r) => s + r.d.valueCents, 0))}</span>
              </div>
              <div className="space-y-2">
                {col.map(({ d, client }) => (
                  <div key={d.id} className="card p-2.5 text-sm">
                    <Link href={`/deals?edit=${d.id}`} className="font-medium text-ink no-underline">{d.title}</Link>
                    <div className="text-xs text-muted">{client ?? "No client"} · {money(d.valueCents)}</div>
                    <div className="mt-1 flex items-center justify-between">
                      <BizDot biz={byId.get(d.businessId)} />
                      <span className="text-xs text-muted">{d.expectedClose ? fmtDate(d.expectedClose) : ""}</span>
                    </div>
                    <form action={moveDeal.bind(null, d.id)} className="mt-2">
                      <AutoSubmitSelect name="stage" defaultValue={d.stage} className="input py-1 text-xs">
                        {DEAL_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </AutoSubmitSelect>
                    </form>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <Card title={editing ? `Edit: ${editing.title}` : "New deal"} actions={editing && <Link href="/deals" className="btn-secondary btn-sm">Cancel</Link>}>
        <form action={editing ? updateDeal.bind(null, editing.id) : createDeal} className="grid gap-3 md:grid-cols-3" key={editing?.id ?? "new"}>
          {!editing && <Field label="Business"><BusinessSelect businesses={businesses} current={current} /></Field>}
          <Field label="Title"><input name="title" defaultValue={editing?.title} className="input" required /></Field>
          <Field label="Client"><select name="clientId" defaultValue={editing?.clientId ?? ""} className="input"><Options items={clients} empty="None" /></select></Field>
          <Field label="Value"><input name="value" defaultValue={editing ? centsToInput(editing.valueCents) : ""} className="input" inputMode="decimal" /></Field>
          <Field label="Stage">
            <select name="stage" defaultValue={editing?.stage ?? "lead"} className="input">{DEAL_STAGES.map((s) => <option key={s}>{s}</option>)}</select>
          </Field>
          <Field label="Expected close"><input type="date" name="expectedClose" defaultValue={editing?.expectedClose ?? ""} className="input" /></Field>
          <Field label="Source"><input name="source" defaultValue={editing?.source ?? ""} className="input" placeholder="Referral, inbound…" /></Field>
          <Field label="Notes" className="md:col-span-3"><textarea name="notes" defaultValue={editing?.notes ?? ""} rows={2} className="input" /></Field>
          <div className="flex gap-2 md:col-span-3">
            <SubmitButton>{editing ? "Save deal" : "Add deal"}</SubmitButton>
          </div>
        </form>
        {editing && (
          <form action={deleteDeal.bind(null, editing.id)} className="mt-3">
            <SubmitButton className="btn-danger btn-sm" confirm="Delete this deal?">Delete deal</SubmitButton>
          </form>
        )}
      </Card>
    </>
  );
}

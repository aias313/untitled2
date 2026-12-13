import { Field, Options } from "@/components/ui";
import { centsToInput } from "@/lib/util";

type P = { name?: string; clientId?: number | null; status?: string; billingType?: string; hourlyRateCents?: number; budgetCents?: number; startDate?: string | null; dueDate?: string | null; description?: string | null };

export function ProjectFields({ p = {}, clients }: { p?: P; clients: { id: number; name: string }[] }) {
  return (
    <>
      <Field label="Name"><input name="name" defaultValue={p.name} className="input" required /></Field>
      <Field label="Client"><select name="clientId" defaultValue={p.clientId ?? ""} className="input"><Options items={clients} empty="None" /></select></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Billing">
          <select name="billingType" defaultValue={p.billingType ?? "hourly"} className="input">
            <option value="hourly">Hourly</option><option value="fixed">Fixed fee</option><option value="retainer">Retainer</option>
          </select>
        </Field>
        <Field label="Status">
          <select name="status" defaultValue={p.status ?? "active"} className="input">
            <option value="active">Active</option><option value="on_hold">On hold</option><option value="completed">Completed</option>
          </select>
        </Field>
        <Field label="Hourly rate"><input name="hourlyRate" defaultValue={p.hourlyRateCents ? centsToInput(p.hourlyRateCents) : ""} className="input" inputMode="decimal" /></Field>
        <Field label="Budget / fee"><input name="budget" defaultValue={p.budgetCents ? centsToInput(p.budgetCents) : ""} className="input" inputMode="decimal" /></Field>
        <Field label="Start"><input type="date" name="startDate" defaultValue={p.startDate ?? ""} className="input" /></Field>
        <Field label="Due"><input type="date" name="dueDate" defaultValue={p.dueDate ?? ""} className="input" /></Field>
      </div>
      <Field label="Description"><textarea name="description" defaultValue={p.description ?? ""} rows={3} className="input" /></Field>
    </>
  );
}

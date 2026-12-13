import { Field } from "@/components/ui";
import { centsToInput } from "@/lib/util";

type E = { name?: string; date?: string; startTime?: string | null; venue?: string | null; description?: string | null; capacity?: number | null; ticketPriceCents?: number; status?: string };

export function EventFields({ e = {} }: { e?: E }) {
  return (
    <>
      <Field label="Name"><input name="name" defaultValue={e.name} className="input" required /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date"><input type="date" name="date" defaultValue={e.date} className="input" required /></Field>
        <Field label="Start time"><input type="time" name="startTime" defaultValue={e.startTime ?? ""} className="input" /></Field>
        <Field label="Capacity"><input type="number" name="capacity" defaultValue={e.capacity ?? ""} className="input" /></Field>
        <Field label="Ticket price"><input name="ticketPrice" defaultValue={e.ticketPriceCents ? centsToInput(e.ticketPriceCents) : ""} className="input" inputMode="decimal" /></Field>
      </div>
      <Field label="Venue"><input name="venue" defaultValue={e.venue ?? ""} className="input" /></Field>
      <Field label="Status">
        <select name="status" defaultValue={e.status ?? "planning"} className="input">
          <option value="planning">Planning</option><option value="announced">Announced</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option>
        </select>
      </Field>
      <Field label="Description"><textarea name="description" defaultValue={e.description ?? ""} rows={3} className="input" /></Field>
    </>
  );
}

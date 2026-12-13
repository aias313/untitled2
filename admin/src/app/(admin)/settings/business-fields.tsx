import { Field } from "@/components/ui";

type B = Partial<Record<string, string | number | null>>;

export function BusinessFields({ b = {} }: { b?: B }) {
  const v = (k: string) => (b[k] ?? "") as string | number;
  return (
    <div className="space-y-6">
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Name" className="md:col-span-2"><input name="name" defaultValue={v("name")} className="input" required /></Field>
        <Field label="Short name"><input name="shortName" defaultValue={v("shortName")} className="input" required /></Field>
        <Field label="Legal name"><input name="legalName" defaultValue={v("legalName")} className="input" /></Field>
        <Field label="Colour"><input type="color" name="color" defaultValue={(v("color") as string) || "#2E5E96"} className="input h-10 p-1" /></Field>
        <Field label="Website"><input name="website" defaultValue={v("website")} className="input" /></Field>
        <Field label="Mailing address" className="md:col-span-3" hint="Required in every marketing email by CASL, and shown on invoices."><textarea name="address" defaultValue={v("address")} rows={2} className="input" /></Field>
        <Field label="Email"><input name="email" type="email" defaultValue={v("email")} className="input" /></Field>
        <Field label="Phone"><input name="phone" defaultValue={v("phone")} className="input" /></Field>
        <Field label="Logo URL"><input name="logoUrl" defaultValue={v("logoUrl")} className="input" /></Field>
      </div>
      <div>
        <h2 className="mb-2">Invoicing &amp; tax</h2>
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="GST/HST number"><input name="taxNumber" defaultValue={v("taxNumber")} className="input" /></Field>
          <Field label="Tax label"><input name="taxLabel" defaultValue={v("taxLabel") || "HST"} className="input" /></Field>
          <Field label="Default tax %"><input name="defaultTaxRate" defaultValue={v("defaultTaxRate") === "" ? 13 : v("defaultTaxRate")} className="input" inputMode="decimal" /></Field>
          <Field label="Currency"><input name="currency" defaultValue={v("currency") || "CAD"} className="input" /></Field>
          <Field label="Invoice prefix"><input name="invoicePrefix" defaultValue={v("invoicePrefix") || "INV-"} className="input" /></Field>
          <Field label="Next number"><input name="nextInvoiceNumber" defaultValue={v("nextInvoiceNumber") || 1001} className="input" inputMode="numeric" /></Field>
          <Field label="Payment terms (days)"><input name="paymentTermsDays" defaultValue={v("paymentTermsDays") || 30} className="input" inputMode="numeric" /></Field>
          <Field label="Default invoice notes" className="md:col-span-4"><textarea name="invoiceNotes" defaultValue={v("invoiceNotes")} rows={2} className="input" placeholder="Payment by e-Transfer to … / wire details" /></Field>
        </div>
      </div>
      <div>
        <h2 className="mb-2">Email sender</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="From name"><input name="senderName" defaultValue={v("senderName")} className="input" /></Field>
          <Field label="From email" hint="Must be a domain your SMTP provider has verified."><input name="senderEmail" type="email" defaultValue={v("senderEmail")} className="input" /></Field>
          <Field label="Reply-to"><input name="replyTo" type="email" defaultValue={v("replyTo")} className="input" /></Field>
        </div>
      </div>
    </div>
  );
}

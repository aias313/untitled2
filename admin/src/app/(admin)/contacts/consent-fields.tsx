import { Field } from "@/components/ui";

export const CONSENT_LABELS: Record<string, string> = {
  express: "Express: opted in (no expiry)",
  implied_membership: "Implied: member / existing relationship (2 years)",
  implied_inquiry: "Implied: inquiry (6 months)",
  implied_public: "Implied: published address, role-relevant only",
  none: "No consent: cannot receive marketing email",
};

export function ConsentFields({ type, date, source }: { type?: string; date?: string | null; source?: string | null }) {
  return (
    <>
      <Field label="Email consent (CASL)">
        <select name="consentType" defaultValue={type ?? "none"} className="input">
          {Object.entries(CONSENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Consent / last activity date"><input type="date" name="consentDate" defaultValue={date ?? ""} className="input" /></Field>
        <Field label="Source"><input name="consentSource" defaultValue={source ?? ""} placeholder="Signup form, event…" className="input" /></Field>
      </div>
    </>
  );
}

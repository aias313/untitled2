import { fmtDate, money } from "@/lib/util";

type Biz = { name: string; legalName: string | null; address: string | null; email: string | null; phone: string | null; website: string | null; taxNumber: string | null; taxLabel: string; logoUrl: string | null };
type Inv = { number: string; issueDate: string; dueDate: string; status: string; currency: string; taxRate: number; subtotalCents: number; taxCents: number; totalCents: number; notes: string | null; paidAt: string | null };
type Item = { id: number; description: string; quantity: number; unitPriceCents: number; amountCents: number };
type Client = { name: string; email: string | null; address: string | null } | null;

export function InvoiceDocument({ biz, inv, items, client }: { biz: Biz; inv: Inv; items: Item[]; client: Client }) {
  return (
    <div className="mx-auto max-w-3xl bg-white p-10 text-sm text-ink shadow-sm ring-1 ring-line print:p-0 print:shadow-none print:ring-0">
      <div className="flex items-start justify-between gap-6">
        <div>
          {biz.logoUrl ? <img src={biz.logoUrl} alt={biz.name} className="mb-3 max-h-14" /> : <div className="mb-2 text-lg font-semibold">{biz.name}</div>}
          <div className="whitespace-pre-line text-muted">
            {biz.legalName ?? biz.name}{"\n"}{biz.address}{biz.email ? `\n${biz.email}` : ""}{biz.phone ? `\n${biz.phone}` : ""}
          </div>
          {biz.taxNumber && <div className="mt-1 text-muted">{biz.taxLabel} # {biz.taxNumber}</div>}
        </div>
        <div className="text-right">
          <div className="text-2xl font-semibold tracking-tight">Invoice</div>
          <div className="mt-1 text-muted">{inv.number}</div>
          {inv.status === "paid" && <div className="mt-2 inline-block rounded bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">PAID {inv.paidAt ? fmtDate(inv.paidAt) : ""}</div>}
          {inv.status === "void" && <div className="mt-2 inline-block rounded bg-gray-100 px-2 py-0.5 text-xs font-semibold">VOID</div>}
        </div>
      </div>
      <div className="mt-8 grid grid-cols-2 gap-6">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">Bill to</div>
          <div className="mt-1 whitespace-pre-line">{client ? `${client.name}${client.address ? `\n${client.address}` : ""}${client.email ? `\n${client.email}` : ""}` : "—"}</div>
        </div>
        <div className="text-right">
          <div><span className="text-muted">Issued </span>{fmtDate(inv.issueDate)}</div>
          <div><span className="text-muted">Due </span>{fmtDate(inv.dueDate)}</div>
        </div>
      </div>
      <table className="mt-8 w-full">
        <thead>
          <tr className="border-b border-ink text-left text-xs uppercase tracking-wide text-muted">
            <th className="py-2">Description</th><th className="py-2 text-right">Qty</th><th className="py-2 text-right">Rate</th><th className="py-2 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id} className="border-b border-line">
              <td className="py-2 pr-4 whitespace-pre-line">{i.description}</td>
              <td className="py-2 text-right">{i.quantity}</td>
              <td className="py-2 text-right">{money(i.unitPriceCents, inv.currency)}</td>
              <td className="py-2 text-right">{money(i.amountCents, inv.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-4 ml-auto w-64 space-y-1">
        <div className="flex justify-between"><span className="text-muted">Subtotal</span><span>{money(inv.subtotalCents, inv.currency)}</span></div>
        <div className="flex justify-between"><span className="text-muted">{biz.taxLabel} ({inv.taxRate}%)</span><span>{money(inv.taxCents, inv.currency)}</span></div>
        <div className="flex justify-between border-t border-ink pt-1 text-base font-semibold"><span>Total {inv.currency}</span><span>{money(inv.totalCents, inv.currency)}</span></div>
      </div>
      {inv.notes && <div className="mt-10 whitespace-pre-line border-t border-line pt-4 text-muted">{inv.notes}</div>}
    </div>
  );
}

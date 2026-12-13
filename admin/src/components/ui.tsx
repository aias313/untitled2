import Link from "next/link";
import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className = "", pad = true }: {
  title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          {title && <h2>{title}</h2>}
          {actions}
        </div>
      )}
      <div className={pad ? "p-4" : ""}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, href }: { label: string; value: ReactNode; hint?: ReactNode; href?: string }) {
  const body = (
    <div className="card h-full p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-ink">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
  return href ? <Link href={href} className="no-underline">{body}</Link> : body;
}

const TONES: Record<string, string> = {
  gray: "bg-gray-100 text-gray-700",
  blue: "bg-blue-50 text-blue-700",
  green: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-800",
  red: "bg-red-50 text-red-700",
  purple: "bg-violet-50 text-violet-700",
};

const STATUS_TONE: Record<string, keyof typeof TONES> = {
  draft: "gray", sent: "blue", paid: "green", void: "gray", overdue: "red",
  lead: "amber", qualified: "blue", proposal: "purple", won: "green", lost: "gray",
  active: "green", past: "gray", on_hold: "amber", completed: "gray", lapsed: "amber", cancelled: "gray",
  todo: "gray", doing: "blue", done: "green",
  scheduled: "blue", due: "amber", published: "green", failed: "red", sending: "amber", queued: "gray",
  planning: "gray", announced: "blue", prospect: "amber", committed: "blue", invoiced: "purple",
  income: "green", expense: "red", high: "red", normal: "gray", low: "gray",
  registered: "blue", attended: "green", no_show: "amber",
};

export function Badge({ children, tone }: { children: ReactNode; tone?: keyof typeof TONES }) {
  const t = tone ?? STATUS_TONE[String(children)] ?? "gray";
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${TONES[t]}`}>
      {String(children).replace(/_/g, " ")}
    </span>
  );
}

export function BizDot({ biz }: { biz?: { shortName: string; color: string } | null }) {
  if (!biz) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      <span className="h-2 w-2 rounded-full" style={{ background: biz.color }} />
      {biz.shortName}
    </span>
  );
}

export function Field({ label, children, hint, className = "" }: { label: string; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label>{label}</label>
      {children}
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-4 py-10 text-center text-sm text-muted">{children}</div>;
}

export function TableCard({ children, empty, title, actions }: { children: ReactNode; empty?: ReactNode; title?: ReactNode; actions?: ReactNode }) {
  return (
    <Card title={title} actions={actions} pad={false}>
      {empty ? <Empty>{empty}</Empty> : <div className="overflow-x-auto">{children}</div>}
    </Card>
  );
}

/** Select of businesses for create forms; preselects the current scope. */
export function BusinessSelect({ businesses, current, name = "businessId" }: {
  businesses: { id: number; name: string }[]; current: { id: number } | null; name?: string;
}) {
  return (
    <select name={name} className="input" defaultValue={current?.id ?? businesses[0]?.id} required>
      {businesses.map((b) => (
        <option key={b.id} value={b.id}>{b.name}</option>
      ))}
    </select>
  );
}

export function Options({ items, empty }: { items: { id: number; name: string }[]; empty?: string }) {
  return (
    <>
      {empty !== undefined && <option value="">{empty}</option>}
      {items.map((i) => (
        <option key={i.id} value={i.id}>{i.name}</option>
      ))}
    </>
  );
}

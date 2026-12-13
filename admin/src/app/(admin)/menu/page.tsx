import Link from "next/link";
import { NAV } from "../nav-items";

export default function MenuPage() {
  return (
    <div className="space-y-4">
      {NAV.map((s, i) => (
        <div key={i}>
          {s.section && <h2 className="mb-2">{s.section}</h2>}
          <div className="grid grid-cols-2 gap-2">
            {s.items.map((it) => (
              <Link key={it.href} href={it.href} className="card px-3 py-2 text-sm text-ink no-underline">{it.label}</Link>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV } from "./nav-items";

export function Nav() {
  const path = usePathname();
  const all = NAV.flatMap((s) => s.items.map((i) => i.href));
  // Longest matching prefix wins, so /email/lists does not also light up /email.
  const active = all.filter((h) => (h === "/" ? path === "/" : path === h || path.startsWith(h + "/"))).sort((a, b) => b.length - a.length)[0];
  return (
    <nav className="flex-1 overflow-y-auto px-2 pb-4">
      {NAV.map((s, i) => (
        <div key={i} className="mt-3">
          {s.section && <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted/80">{s.section}</div>}
          {s.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`block rounded-md px-2 py-1.5 text-sm no-underline ${
                active === item.href ? "bg-canvas font-medium text-ink" : "text-muted hover:bg-canvas hover:text-ink"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}

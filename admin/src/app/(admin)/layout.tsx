import Link from "next/link";
import { getScope } from "@/lib/scope";
import { AutoSubmitSelect } from "@/components/client";
import { Nav } from "./nav";
import { logout, setScope } from "./actions";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { businesses, current } = await getScope();
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-line bg-white md:flex print:hidden">
        <Link href="/" className="flex items-center gap-2 px-4 py-4 text-sm font-semibold text-ink no-underline">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-ink text-xs text-white">BA</span>
          Business Admin
        </Link>
        <Nav />
        <form action={logout} className="mt-auto border-t border-line p-3">
          <button className="w-full rounded-md px-2 py-1.5 text-left text-sm text-muted hover:bg-canvas">Sign out</button>
        </form>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-white/90 px-6 py-2.5 backdrop-blur print:hidden">
          <span className="text-xs font-medium uppercase tracking-wide text-muted">Business</span>
          <form action={setScope}>
            <AutoSubmitSelect name="biz" defaultValue={current ? String(current.id) : "all"} className="input w-auto py-1.5">
              <option value="all">All businesses</option>
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </AutoSubmitSelect>
          </form>
          {current && <span className="h-2.5 w-2.5 rounded-full" style={{ background: current.color }} />}
          <div className="ml-auto md:hidden">
            <Link href="/menu" className="btn-secondary btn-sm">Menu</Link>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-6">{children}</main>
      </div>
    </div>
  );
}

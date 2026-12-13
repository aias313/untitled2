import Link from "next/link";
import { and, asc, gte, inArray, lt, or, isNull } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getScope, scoped } from "@/lib/scope";
import { TZ, fmtDateTime, today } from "@/lib/util";
import { Badge, BizDot, BusinessSelect, Card, Field, PageHeader, TableCard } from "@/components/ui";
import { CopyButton } from "@/components/client";
import { createPost } from "./actions";
import { PostForm } from "./post-form";

function dayKey(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

export default async function SocialPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  const month = m ?? today().slice(0, 7);
  const [y, mo] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, mo - 1, 1));
  const next = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
  const prev = new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7);
  const { businesses, current, byId } = await getScope();
  const inMonth = await db.select().from(schema.socialPosts).where(and(
    scoped(schema.socialPosts.businessId, current),
    gte(schema.socialPosts.scheduledAt, new Date(Date.UTC(y, mo - 1, 0)).toISOString()),
    lt(schema.socialPosts.scheduledAt, new Date(Date.UTC(y, mo, 2)).toISOString()),
  ));
  const queue = await db.select().from(schema.socialPosts).where(and(
    scoped(schema.socialPosts.businessId, current),
    or(inArray(schema.socialPosts.status, ["due", "failed", "draft"]), isNull(schema.socialPosts.scheduledAt)),
  )).orderBy(asc(schema.socialPosts.createdAt));
  const byDay = new Map<string, typeof inMonth>();
  for (const p of inMonth) {
    const k = dayKey(p.scheduledAt!);
    byDay.set(k, [...(byDay.get(k) ?? []), p]);
  }
  const lead = (first.getUTCDay() + 6) % 7; // Monday-first
  const days = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const cells = Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, i) => i - lead + 1);
  const due = queue.filter((p) => p.status === "due" || p.status === "failed");
  const t = today();
  const webhook = !!process.env.SOCIAL_WEBHOOK_URL;

  return (
    <>
      <PageHeader title="Social" subtitle={webhook ? "Scheduled posts are sent to your publishing webhook when due." : "No publishing webhook set: due posts land in 'Ready to post' for one-click copy. See Settings."} />
      {due.length > 0 && (
        <TableCard title={`Ready to post (${due.length})`}>
          <table className="table"><tbody>{due.map((p) => (
            <tr key={p.id}>
              <td><Link href={`/social/${p.id}`}>{p.content.slice(0, 90)}{p.content.length > 90 ? "…" : ""}</Link><div className="text-xs text-muted">{p.platforms.replace(/,/g, ", ")} · {fmtDateTime(p.scheduledAt)}</div></td>
              <td><Badge>{p.status}</Badge>{p.error && <div className="text-xs text-red-700">{p.error}</div>}</td>
              <td className="w-20"><CopyButton text={p.content + (p.link ? `\n${p.link}` : "")} /></td>
            </tr>
          ))}</tbody></table>
        </TableCard>
      )}
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card title={first.toLocaleDateString("en-CA", { month: "long", year: "numeric", timeZone: "UTC" })} actions={
            <div className="flex gap-1"><Link href={`/social?m=${prev}`} className="btn-secondary btn-sm">←</Link><Link href="/social" className="btn-secondary btn-sm">Today</Link><Link href={`/social?m=${next}`} className="btn-secondary btn-sm">→</Link></div>
          } pad={false}>
            <div className="grid grid-cols-7 border-b border-line text-center text-xs font-medium text-muted">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-2">{d}</div>)}
            </div>
            <div className="grid grid-cols-7">
              {cells.map((d, i) => {
                const key = d >= 1 && d <= days ? `${month}-${String(d).padStart(2, "0")}` : null;
                const posts = key ? byDay.get(key) ?? [] : [];
                return (
                  <div key={i} className={`min-h-24 border-b border-r border-line p-1 ${!key ? "bg-canvas/60" : ""} ${key === t ? "bg-blue-50/50" : ""}`}>
                    {key && <div className="mb-1 text-right text-xs text-muted">{d}</div>}
                    {posts.map((p) => (
                      <Link key={p.id} href={`/social/${p.id}`} className="mb-1 block truncate rounded px-1 py-0.5 text-[11px] !font-normal no-underline" style={{ background: (byId.get(p.businessId)?.color ?? "#999") + "22", color: "#111" }}>
                        {new Date(p.scheduledAt!).toLocaleTimeString("en-CA", { timeZone: TZ, hour: "numeric", minute: "2-digit" })} {p.status === "published" ? "✓ " : ""}{p.content}
                      </Link>
                    ))}
                  </div>
                );
              })}
            </div>
          </Card>
          <TableCard title="Drafts" empty={queue.filter((p) => p.status === "draft").length === 0 && "No drafts."}>
            <table className="table"><tbody>{queue.filter((p) => p.status === "draft").map((p) => (
              <tr key={p.id}><td><Link href={`/social/${p.id}`}>{p.content.slice(0, 100)}</Link></td><td><BizDot biz={byId.get(p.businessId)} /></td><td className="text-xs text-muted">{p.platforms.replace(/,/g, ", ")}</td></tr>
            ))}</tbody></table>
          </TableCard>
        </div>
        <Card title="New post">
          <form action={createPost}>
            <PostForm>
              <Field label="Business"><BusinessSelect businesses={businesses} current={current} /></Field>
            </PostForm>
          </form>
        </Card>
      </div>
    </>
  );
}

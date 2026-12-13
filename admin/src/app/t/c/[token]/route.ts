import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";

/** Click tracking. Redirects only to URLs that appear in the campaign itself, so it can't be used as an open redirect. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const target = new URL(req.url).searchParams.get("u") ?? "";
  const [row] = await db.select({ s: schema.campaignSends, html: schema.campaigns.html }).from(schema.campaignSends)
    .innerJoin(schema.campaigns, eq(schema.campaigns.id, schema.campaignSends.campaignId))
    .where(eq(schema.campaignSends.token, token));
  if (!row || !/^https?:\/\//.test(target) || !row.html.includes(target)) return new Response("Link not found", { status: 404 });
  const now = new Date().toISOString();
  await db.update(schema.campaignSends).set({ clickedAt: row.s.clickedAt ?? now, openedAt: row.s.openedAt ?? now }).where(eq(schema.campaignSends.id, row.s.id));
  return Response.redirect(target, 302);
}

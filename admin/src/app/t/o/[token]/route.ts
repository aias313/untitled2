import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/lib/db";

const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

/** Open-tracking pixel. Approximate: some clients block images, others (Apple Mail) prefetch them. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await db.update(schema.campaignSends).set({ openedAt: new Date().toISOString() })
    .where(and(eq(schema.campaignSends.token, token), isNull(schema.campaignSends.openedAt)));
  return new Response(GIF, { headers: { "content-type": "image/gif", "cache-control": "no-store" } });
}

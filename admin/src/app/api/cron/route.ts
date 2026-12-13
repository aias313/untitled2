import { timingSafeEqual, createHash } from "node:crypto";
import { runJobs } from "@/lib/jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Runs scheduled work. Call every minute with `Authorization: Bearer <CRON_SECRET>` (Vercel Cron sends this automatically). */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const h = (s: string) => createHash("sha256").update(s).digest();
  if (!secret || !timingSafeEqual(h(given), h(secret))) return new Response("Unauthorized", { status: 401 });
  return Response.json(await runJobs());
}

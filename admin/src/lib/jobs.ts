import { and, eq, lte } from "drizzle-orm";
import { db, schema } from "./db";
import { dispatchQueued, queueCampaign } from "./campaigns";

/** Hand a due social post to the publishing webhook (Zapier / Make / n8n), or mark it due for manual posting. */
export async function publishPost(postId: number) {
  const [row] = await db
    .select({ post: schema.socialPosts, business: schema.businesses })
    .from(schema.socialPosts)
    .innerJoin(schema.businesses, eq(schema.businesses.id, schema.socialPosts.businessId))
    .where(eq(schema.socialPosts.id, postId));
  if (!row) throw new Error("Post not found");
  const url = process.env.SOCIAL_WEBHOOK_URL;
  if (!url) {
    await db.update(schema.socialPosts).set({ status: "due" }).where(eq(schema.socialPosts.id, postId));
    return "due";
  }
  const { post, business } = row;
  const payload = {
    id: post.id,
    business: business.name,
    platforms: post.platforms.split(",").filter(Boolean),
    content: post.content,
    link: post.link,
    media: post.mediaUrls.split("\n").map((s) => s.trim()).filter(Boolean),
    scheduledAt: post.scheduledAt,
  };
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    if (!res.ok) throw new Error(`Webhook answered ${res.status}`);
    await db
      .update(schema.socialPosts)
      .set({ status: "published", publishedAt: new Date().toISOString(), error: null })
      .where(eq(schema.socialPosts.id, postId));
    return "published";
  } catch (e) {
    await db
      .update(schema.socialPosts)
      .set({ status: "failed", error: e instanceof Error ? e.message : String(e) })
      .where(eq(schema.socialPosts.id, postId));
    return "failed";
  }
}

/** Everything time-based: scheduled campaigns, the email send queue, scheduled posts. Run every minute. */
export async function runJobs() {
  const now = new Date().toISOString();
  const result = { campaignsStarted: 0, emailsSent: 0, postsProcessed: 0, errors: [] as string[] };

  const dueCampaigns = await db
    .select({ id: schema.campaigns.id })
    .from(schema.campaigns)
    .where(and(eq(schema.campaigns.status, "scheduled"), lte(schema.campaigns.scheduledAt, now)));
  for (const c of dueCampaigns) {
    try {
      // queueCampaign only proceeds from draft, so step back through draft keeping the schedule record.
      await db.update(schema.campaigns).set({ status: "draft" }).where(eq(schema.campaigns.id, c.id));
      await queueCampaign(c.id);
      result.campaignsStarted++;
    } catch (e) {
      result.errors.push(`campaign ${c.id}: ${e instanceof Error ? e.message : e}`);
    }
  }

  for (let i = 0; i < 10; i++) {
    const n = await dispatchQueued(50);
    result.emailsSent += n;
    if (n === 0) break;
  }

  const duePosts = await db
    .select({ id: schema.socialPosts.id })
    .from(schema.socialPosts)
    .where(and(eq(schema.socialPosts.status, "scheduled"), lte(schema.socialPosts.scheduledAt, now)));
  for (const p of duePosts) {
    await publishPost(p.id);
    result.postsProcessed++;
  }
  return result;
}

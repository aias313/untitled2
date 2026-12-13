"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/lib/db";
import { publishPost } from "@/lib/jobs";
import { num, req, str, zonedInputToIso } from "@/lib/util";

function fields(fd: FormData) {
  const scheduledLocal = str(fd, "scheduledAt");
  const platforms = fd.getAll("platforms").map(String).join(",");
  const intent = str(fd, "intent") ?? "draft";
  return {
    content: req(fd, "content"),
    mediaUrls: str(fd, "mediaUrls") ?? "",
    link: str(fd, "link"),
    platforms,
    notes: str(fd, "notes"),
    scheduledAt: scheduledLocal ? zonedInputToIso(scheduledLocal) : null,
    status: (intent === "schedule" && scheduledLocal ? "scheduled" : "draft") as "draft" | "scheduled",
  };
}

export async function createPost(fd: FormData) {
  const f = fields(fd);
  if (f.status === "scheduled" && !f.platforms) throw new Error("Pick at least one platform");
  await db.insert(schema.socialPosts).values({ businessId: Number(req(fd, "businessId")), ...f });
  redirect("/social");
}

export async function updatePost(id: number, fd: FormData) {
  await db.update(schema.socialPosts).set({ ...fields(fd), error: null }).where(eq(schema.socialPosts.id, id));
  redirect("/social");
}

export async function publishNow(id: number) {
  await publishPost(id);
  revalidatePath(`/social/${id}`);
  revalidatePath("/social");
}

export async function markPublished(id: number) {
  await db.update(schema.socialPosts).set({ status: "published", publishedAt: new Date().toISOString(), error: null }).where(eq(schema.socialPosts.id, id));
  revalidatePath(`/social/${id}`);
  revalidatePath("/social");
}

export async function saveMetrics(id: number, fd: FormData) {
  await db.update(schema.socialPosts).set({ impressions: num(fd, "impressions"), engagements: num(fd, "engagements"), clicks: num(fd, "clicks") }).where(eq(schema.socialPosts.id, id));
  revalidatePath(`/social/${id}`);
}

export async function duplicatePost(id: number) {
  const [p] = await db.select().from(schema.socialPosts).where(eq(schema.socialPosts.id, id));
  const [n] = await db.insert(schema.socialPosts).values({
    businessId: p.businessId, content: p.content, mediaUrls: p.mediaUrls, link: p.link, platforms: p.platforms, notes: p.notes,
  }).returning();
  redirect(`/social/${n.id}`);
}

export async function deletePost(id: number) {
  await db.delete(schema.socialPosts).where(eq(schema.socialPosts.id, id));
  redirect("/social");
}

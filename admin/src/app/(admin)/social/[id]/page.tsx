import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { fmtDateTime } from "@/lib/util";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { CopyButton, SubmitButton } from "@/components/client";
import { deletePost, duplicatePost, markPublished, publishNow, saveMetrics, updatePost } from "../actions";
import { PostForm } from "../post-form";

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const [p] = await db.select().from(schema.socialPosts).where(eq(schema.socialPosts.id, id));
  if (!p) notFound();
  return (
    <>
      <PageHeader
        title="Post"
        subtitle={<><Badge>{p.status}</Badge> {p.scheduledAt && `· ${fmtDateTime(p.scheduledAt)}`} {p.publishedAt && `· published ${fmtDateTime(p.publishedAt)}`}</>}
        actions={<>
          <CopyButton text={p.content + (p.link ? `\n${p.link}` : "")} label="Copy text" />
          <form action={duplicatePost.bind(null, id)}><SubmitButton className="btn-secondary">Duplicate</SubmitButton></form>
        </>}
      />
      {p.error && <div className="card mb-4 border-red-200 bg-red-50 p-3 text-sm text-red-800">{p.error}</div>}
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Card title="Edit">
          <form action={updatePost.bind(null, id)}><PostForm post={p} /></form>
        </Card>
        <div className="space-y-4">
          {p.status !== "published" && (
            <Card title="Publish">
              <div className="flex flex-wrap gap-2">
                {process.env.SOCIAL_WEBHOOK_URL && <form action={publishNow.bind(null, id)}><SubmitButton confirm="Send this post to the networks now?">Publish now</SubmitButton></form>}
                <form action={markPublished.bind(null, id)}><SubmitButton className="btn-secondary">I posted it manually</SubmitButton></form>
              </div>
            </Card>
          )}
          <Card title="Results">
            <form action={saveMetrics.bind(null, id)} className="space-y-3">
              <Field label="Impressions"><input name="impressions" type="number" defaultValue={p.impressions ?? ""} className="input" /></Field>
              <Field label="Engagements"><input name="engagements" type="number" defaultValue={p.engagements ?? ""} className="input" /></Field>
              <Field label="Link clicks"><input name="clicks" type="number" defaultValue={p.clicks ?? ""} className="input" /></Field>
              <SubmitButton className="btn-secondary">Save results</SubmitButton>
            </form>
          </Card>
          <form action={deletePost.bind(null, id)}><SubmitButton className="btn-danger" confirm="Delete this post?">Delete post</SubmitButton></form>
        </div>
      </div>
    </>
  );
}

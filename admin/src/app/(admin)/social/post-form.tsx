import { PLATFORMS } from "@/lib/schema";
import { isoToZonedInput } from "@/lib/util";
import { Field } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { Composer } from "./composer";

type Post = { content: string; platforms: string; mediaUrls: string; link: string | null; scheduledAt: string | null; notes: string | null };

export function PostForm({ post, children }: { post?: Post; children?: React.ReactNode }) {
  return (
    <div className="space-y-3">
      {children}
      <Composer platforms={PLATFORMS} defaultContent={post?.content} defaultPlatforms={post?.platforms.split(",").filter(Boolean)} />
      <Field label="Image / video URLs" hint="One per line. Public URLs (Canva export, Drive public link, your site)."><textarea name="mediaUrls" defaultValue={post?.mediaUrls} rows={2} className="input" /></Field>
      <Field label="Link"><input name="link" type="url" defaultValue={post?.link ?? ""} className="input" /></Field>
      <Field label="Publish at (Ottawa time)"><input type="datetime-local" name="scheduledAt" defaultValue={isoToZonedInput(post?.scheduledAt)} className="input" /></Field>
      <Field label="Internal notes"><input name="notes" defaultValue={post?.notes ?? ""} className="input" /></Field>
      <div className="flex gap-2">
        <button name="intent" value="schedule" className="btn">Schedule</button>
        <SubmitButton className="btn-secondary">Save draft</SubmitButton>
      </div>
    </div>
  );
}

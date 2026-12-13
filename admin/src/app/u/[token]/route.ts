import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { escapeHtml } from "@/lib/util";

// Unsubscribe link from every campaign email. GET shows a confirmation button (so link scanners
// don't unsubscribe people); POST unsubscribes, which also serves RFC 8058 one-click from mail clients.

function page(title: string, body: string) {
  return new Response(
    `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${title}</title></head>
<body style="font-family:system-ui,Arial,sans-serif;background:#f6f6f4;margin:0;padding:48px 16px"><div style="max-width:420px;margin:0 auto;background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:28px">${body}</div></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
}

async function find(token: string) {
  const [row] = await db
    .select({ c: schema.contacts, b: schema.businesses })
    .from(schema.contacts)
    .innerJoin(schema.businesses, eq(schema.businesses.id, schema.contacts.businessId))
    .where(eq(schema.contacts.token, token));
  return row;
}

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const row = await find(token);
  if (!row) return page("Not found", "<p>This link is no longer valid.</p>");
  const name = escapeHtml(row.b.name);
  if (row.c.unsubscribed) return page("Unsubscribed", `<h2 style="margin-top:0">You're unsubscribed</h2><p>You won't receive marketing emails from ${name}.</p>`);
  return page("Unsubscribe", `<h2 style="margin-top:0">Unsubscribe from ${name}?</h2>
<p style="color:#555">${escapeHtml(row.c.email ?? "")} will stop receiving marketing emails from ${name}.</p>
<form method="post"><button style="background:#111;color:#fff;border:0;border-radius:24px;padding:10px 22px;font-size:15px;cursor:pointer">Unsubscribe</button></form>`);
}

export async function POST(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const row = await find(token);
  if (!row) return page("Not found", "<p>This link is no longer valid.</p>");
  if (!row.c.unsubscribed)
    await db.update(schema.contacts).set({ unsubscribed: true, unsubscribedAt: new Date().toISOString() }).where(eq(schema.contacts.id, row.c.id));
  return page("Unsubscribed", `<h2 style="margin-top:0">You're unsubscribed</h2><p>You won't receive marketing emails from ${escapeHtml(row.b.name)} any more. Sorry to see you go.</p>`);
}

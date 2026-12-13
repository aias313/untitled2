import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "./db";
import { appUrl, escapeHtml, token } from "./util";
import { formatFrom, sendMail } from "./mailer";

type Contact = typeof schema.contacts.$inferSelect;
type Campaign = typeof schema.campaigns.$inferSelect;
type Business = typeof schema.businesses.$inferSelect;

// ---------- CASL consent ----------

const DAY = 24 * 60 * 60 * 1000;

/**
 * Whether we may send a commercial electronic message to this contact under CASL.
 * Express consent does not expire. Implied consent from an existing relationship lasts 2 years from
 * the last interaction; from an inquiry, 6 months. Published-address consent is allowed but flagged.
 */
export function consentStatus(c: Pick<Contact, "email" | "unsubscribed" | "consentType" | "consentDate">, now = new Date()) {
  if (!c.email) return { ok: false, reason: "No email address" } as const;
  if (c.unsubscribed) return { ok: false, reason: "Unsubscribed" } as const;
  switch (c.consentType) {
    case "express":
      return { ok: true, reason: "Express consent" } as const;
    case "implied_membership":
    case "implied_inquiry": {
      if (!c.consentDate) return { ok: false, reason: "Implied consent with no date on record" } as const;
      const limitDays = c.consentType === "implied_membership" ? 730 : 183;
      const expires = new Date(new Date(c.consentDate + "T00:00:00Z").getTime() + limitDays * DAY);
      return expires > now
        ? ({ ok: true, reason: `Implied consent until ${expires.toISOString().slice(0, 10)}` } as const)
        : ({ ok: false, reason: `Implied consent expired ${expires.toISOString().slice(0, 10)}` } as const);
    }
    case "implied_public":
      return { ok: true, reason: "Published address: message must relate to their professional role", warn: true } as const;
    default:
      return { ok: false, reason: "No consent on record" } as const;
  }
}

export async function listRecipients(listId: number) {
  const rows = await db
    .select({ c: schema.contacts })
    .from(schema.listMembers)
    .innerJoin(schema.contacts, eq(schema.contacts.id, schema.listMembers.contactId))
    .where(eq(schema.listMembers.listId, listId));
  const seen = new Set<string>();
  const eligible: Contact[] = [];
  const excluded: { contact: Contact; reason: string }[] = [];
  for (const { c } of rows) {
    const s = consentStatus(c);
    const key = c.email?.toLowerCase();
    if (!s.ok) excluded.push({ contact: c, reason: s.reason });
    else if (key && seen.has(key)) excluded.push({ contact: c, reason: "Duplicate address" });
    else {
      seen.add(key!);
      eligible.push(c);
    }
  }
  return { eligible, excluded, total: rows.length };
}

// ---------- Pre-send checks ----------

export interface Check {
  ok: boolean;
  label: string;
  detail?: string;
}

export async function preflight(campaign: Campaign, business: Business) {
  const checks: Check[] = [];
  const fromEmail = campaign.fromEmail ?? business.senderEmail ?? business.email;
  checks.push({ ok: !!campaign.subject.trim(), label: "Subject line set" });
  checks.push({ ok: !!fromEmail, label: "Sender email set", detail: fromEmail ?? "Set one on the campaign or the business" });
  checks.push({
    ok: !!(business.legalName || business.name) && !!business.address,
    label: "Sender identification (CASL)",
    detail: business.address ? `${business.legalName ?? business.name}, ${business.address}` : "Add a mailing address to the business in Settings",
  });
  checks.push({ ok: true, label: "Unsubscribe link", detail: "Added automatically to every email" });
  checks.push({ ok: !!campaign.html.trim(), label: "Email body written" });
  checks.push({ ok: !!campaign.listId, label: "Recipient list chosen" });
  const tested = !!campaign.testSentAt && campaign.testSentAt >= campaign.updatedAt;
  checks.push({
    ok: tested,
    label: "Test email sent since the last edit",
    detail: tested ? `Sent to ${campaign.testSentTo}` : "Send a test and check it in your inbox",
  });
  let recipients: Awaited<ReturnType<typeof listRecipients>> | null = null;
  if (campaign.listId) {
    recipients = await listRecipients(campaign.listId);
    checks.push({
      ok: recipients.eligible.length > 0,
      label: "Recipients with valid consent",
      detail: `${recipients.eligible.length} eligible, ${recipients.excluded.length} excluded`,
    });
  }
  return { checks, ready: checks.every((c) => c.ok), recipients };
}

// ---------- Rendering ----------

function footerHtml(business: Business, unsubscribeUrl: string) {
  const who = escapeHtml(business.legalName ?? business.name);
  const addr = business.address ? escapeHtml(business.address) : "";
  const contact = business.email ? ` · <a href="mailto:${escapeHtml(business.email)}" style="color:#666">${escapeHtml(business.email)}</a>` : "";
  return `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:32px;border-top:1px solid #ddd">
  <tr><td style="padding:16px 8px;font-family:Arial,sans-serif;font-size:12px;line-height:1.5;color:#666;text-align:center">
    Sent by ${who}${addr ? `<br>${addr}` : ""}${contact}<br>
    You are receiving this because you subscribed or have a relationship with ${who}.<br>
    <a href="${unsubscribeUrl}" style="color:#666">Unsubscribe</a> at any time, free of charge.
  </td></tr>
</table>`;
}

export function renderEmail(opts: {
  campaign: Pick<Campaign, "html" | "previewText" | "subject">;
  business: Business;
  contact: Pick<Contact, "firstName" | "lastName" | "email" | "token">;
  sendToken?: string;
}) {
  const { campaign, business, contact, sendToken } = opts;
  const base = appUrl();
  const unsubscribeUrl = `${base}/u/${contact.token}`;
  const vars: Record<string, string> = {
    first_name: contact.firstName ?? "",
    last_name: contact.lastName ?? "",
    email: contact.email ?? "",
    unsubscribe_url: unsubscribeUrl,
  };
  const fill = (s: string, html: boolean) =>
    s.replace(/\{\{\s*(\w+)(?:\s*\|\s*([^}]*))?\s*\}\}/g, (_, k: string, fallback?: string) => {
      const v = vars[k] || fallback?.trim() || "";
      return html && k !== "unsubscribe_url" ? escapeHtml(v) : v;
    });
  let body = fill(campaign.html, true);
  if (sendToken) {
    // Click tracking: route absolute links through /t/c, which only redirects to links found in this campaign.
    body = body.replace(/href="(https?:\/\/[^"]+)"/g, (m, url: string) =>
      url.startsWith(unsubscribeUrl) ? m : `href="${base}/t/c/${sendToken}?u=${encodeURIComponent(url)}"`,
    );
  }
  const preheader = campaign.previewText
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(campaign.previewText)}</div>`
    : "";
  const pixel = sendToken ? `<img src="${base}/t/o/${sendToken}" width="1" height="1" alt="" style="display:block;border:0">` : "";
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:0;background:#ffffff">${preheader}
<div style="max-width:600px;margin:0 auto;padding:16px">${body}${footerHtml(business, unsubscribeUrl)}</div>${pixel}</body></html>`;
  return {
    subject: fill(campaign.subject, false),
    html,
    headers: {
      "List-Unsubscribe": `<${unsubscribeUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

// ---------- Sending ----------

async function load(campaignId: number) {
  const [row] = await db
    .select({ campaign: schema.campaigns, business: schema.businesses })
    .from(schema.campaigns)
    .innerJoin(schema.businesses, eq(schema.businesses.id, schema.campaigns.businessId))
    .where(eq(schema.campaigns.id, campaignId));
  if (!row) throw new Error("Campaign not found");
  return row;
}

function fromOf(campaign: Campaign, business: Business) {
  const email = campaign.fromEmail ?? business.senderEmail ?? business.email;
  if (!email) throw new Error("No sender email");
  return {
    from: formatFrom(campaign.fromName ?? business.senderName ?? business.name, email),
    replyTo: campaign.replyTo ?? business.replyTo ?? email,
  };
}

export async function sendTest(campaignId: number, to: string) {
  const { campaign, business } = await load(campaignId);
  const fake = { firstName: "Test", lastName: "Recipient", email: to, token: "test-preview" };
  const r = renderEmail({ campaign, business, contact: fake });
  await sendMail({ ...fromOf(campaign, business), to, subject: `[TEST] ${r.subject}`, html: r.html, headers: r.headers });
  await db
    .update(schema.campaigns)
    .set({ testSentAt: new Date().toISOString().replace("T", " ").slice(0, 19), testSentTo: to })
    .where(eq(schema.campaigns.id, campaignId));
}

/** Snapshot the eligible recipients into the send queue and mark the campaign as sending. */
export async function queueCampaign(campaignId: number) {
  const { campaign, business } = await load(campaignId);
  if (campaign.status === "sending" || campaign.status === "sent") return;
  const { ready, recipients } = await preflight(campaign, business);
  if (!ready || !recipients) throw new Error("Pre-send checks have not all passed");
  const rows = recipients.eligible.map((c) => ({ campaignId, contactId: c.id, email: c.email!, token: token(12) }));
  for (let i = 0; i < rows.length; i += 200) await db.insert(schema.campaignSends).values(rows.slice(i, i + 200));
  await db.update(schema.campaigns).set({ status: "sending" }).where(eq(schema.campaigns.id, campaignId));
}

/** Send up to `limit` queued emails, each to one person. Safe to call concurrently. */
export async function dispatchQueued(limit = 50) {
  const claimed = await db.all<{ id: number }>(sql`
    UPDATE campaign_sends SET status = 'sending'
    WHERE id IN (SELECT id FROM campaign_sends WHERE status = 'queued' ORDER BY id LIMIT ${limit})
    RETURNING id`);
  if (claimed.length === 0) return 0;
  const sends = await db
    .select({ send: schema.campaignSends, contact: schema.contacts })
    .from(schema.campaignSends)
    .leftJoin(schema.contacts, eq(schema.contacts.id, schema.campaignSends.contactId))
    .where(inArray(schema.campaignSends.id, claimed.map((c) => c.id)));
  const cache = new Map<number, Awaited<ReturnType<typeof load>>>();
  const touched = new Set<number>();
  for (const { send, contact } of sends) {
    touched.add(send.campaignId);
    try {
      if (!contact || contact.unsubscribed) throw new Error("Contact unsubscribed before sending");
      if (!cache.has(send.campaignId)) cache.set(send.campaignId, await load(send.campaignId));
      const { campaign, business } = cache.get(send.campaignId)!;
      const r = renderEmail({ campaign, business, contact, sendToken: send.token });
      await sendMail({ ...fromOf(campaign, business), to: send.email, subject: r.subject, html: r.html, headers: r.headers });
      await db
        .update(schema.campaignSends)
        .set({ status: "sent", sentAt: new Date().toISOString() })
        .where(eq(schema.campaignSends.id, send.id));
    } catch (e) {
      await db
        .update(schema.campaignSends)
        .set({ status: "failed", error: e instanceof Error ? e.message : String(e) })
        .where(eq(schema.campaignSends.id, send.id));
    }
  }
  for (const id of touched) {
    const [left] = await db
      .select({ n: sql<number>`count(*)` })
      .from(schema.campaignSends)
      .where(and(eq(schema.campaignSends.campaignId, id), inArray(schema.campaignSends.status, ["queued", "sending"])));
    if (left.n === 0)
      await db.update(schema.campaigns).set({ status: "sent", sentAt: new Date().toISOString() }).where(eq(schema.campaigns.id, id));
  }
  return sends.length;
}

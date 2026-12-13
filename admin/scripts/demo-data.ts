/* Fills a database with realistic sample data for screenshots and demos. Run after db:seed on an EMPTY database. */
import { eq } from "drizzle-orm";
import { db, schema } from "../src/lib/db";
import { addDays, today, token } from "../src/lib/util";
import { createInvoice, recalcInvoice, markInvoicePaid } from "../src/lib/invoicing";

const t = today();
const d = (n: number) => addDays(t, n);
const iso = (days: number, hour: number) => { const x = new Date(d(days) + "T00:00:00Z"); x.setUTCHours(hour + 5); return x.toISOString(); };

async function main() {
  const biz = await db.select().from(schema.businesses);
  const mm = biz.find((b) => b.shortName === "M&M")!.id, oac = biz.find((b) => b.shortName === "OAC")!.id, cmc = biz.find((b) => b.shortName === "CMC")!.id;
  await db.update(schema.businesses).set({ address: "Kanata, ON", taxNumber: "123456789RT0001" }).where(eq(schema.businesses.id, mm));
  await db.update(schema.businesses).set({ address: "Ottawa, ON" }).where(eq(schema.businesses.id, oac));
  const cats = new Map((await db.select().from(schema.categories)).map((c) => [c.name, c.id]));

  const client = async (businessId: number, name: string, email: string, status: "lead" | "active" = "active") =>
    (await db.insert(schema.clients).values({ businessId, name, email, status }).returning())[0];
  const ub = await client(mm, "UB Media", "ap@ubmedia.example");
  const neatm = await client(mm, "NEATM", "billing@neatm.example");
  const vuukle = await client(mm, "Vuukle", "finance@vuukle.example");
  await client(mm, "Bidfuse", "hello@bidfuse.example", "lead");

  for (const [title, clientId, v, stage, close] of [
    ["Bidfuse referral retainer", null, 6000, "proposal", 9], ["ProgrammaticX advisory", null, 4500, "qualified", 21],
    ["WPCA FAST channel licensing", null, 18000, "lead", 60], ["NEATM DOOH phase 2", neatm.id, 12000, "proposal", 12],
  ] as const) await db.insert(schema.deals).values({ businessId: mm, title, clientId, valueCents: v * 100, stage, expectedClose: d(close) });

  const proj = async (clientId: number, name: string, rate: number) =>
    (await db.insert(schema.projects).values({ businessId: mm, clientId, name, hourlyRateCents: rate * 100, billingType: "hourly" }).returning())[0];
  const p1 = await proj(ub.id, "Programmatic supply audit", 175);
  const p2 = await proj(neatm.id, "DOOH network monetization", 175);
  for (const [p, day, h, desc] of [[p1, -1, 150, "Supply path review"], [p1, -2, 90, "Seller.json / ads.txt checks"], [p2, -3, 120, "SSP outreach list"], [p2, 0, 60, "Rate card draft"]] as const)
    await db.insert(schema.timeEntries).values({ businessId: mm, projectId: p.id, date: d(day), minutes: h, description: desc });
  for (const [title, due, pr] of [["Send audit deck to UB Media", 0, "high"], ["NEATM rate card review", 2, "normal"], ["Follow up Bidfuse proposal", -1, "high"], ["Book April venue walkthrough", 5, "normal"]] as const)
    await db.insert(schema.tasks).values({ businessId: title.includes("venue") ? oac : mm, projectId: title.includes("UB") ? p1.id : null, title, dueDate: d(due), priority: pr });

  const invoice = async (clientId: number, lines: [string, number][], issued: number, paid?: number) => {
    const inv = await createInvoice(mm, clientId);
    for (const [desc, amt] of lines) await db.insert(schema.invoiceItems).values({ invoiceId: inv.id, description: desc, quantity: 1, unitPriceCents: amt * 100, amountCents: amt * 100 });
    await db.update(schema.invoices).set({ issueDate: d(issued), dueDate: d(issued + 30), status: "sent" }).where(eq(schema.invoices.id, inv.id));
    await recalcInvoice(inv.id);
    if (paid !== undefined) await markInvoicePaid(inv.id, d(paid), "RBC Business");
  };
  await invoice(ub.id, [["Monthly retainer, October", 4000]], -70, -45);
  await invoice(vuukle.id, [["Fractional Head of CTV, October", 6500]], -60, -40);
  await invoice(ub.id, [["Monthly retainer, November", 4000]], -40, -10);
  await invoice(vuukle.id, [["Fractional Head of CTV, November", 6500]], -30, -5);
  await invoice(neatm.id, [["DOOH monetization strategy", 3500]], -45);
  await invoice(ub.id, [["Monthly retainer, December", 4000]], -5);

  const exp = [["Adobe Creative Cloud", 29.37, "Software & subscriptions"], ["Google Workspace", 33.6, "Software & subscriptions"], ["Rogers business internet", 112.99, "Telephone & internet"],
    ["Porter Airlines YOW-YYZ", 412.1, "Travel"], ["Client lunch, Toronto", 86.4, "Meals & entertainment"], ["LinkedIn Premium", 74.99, "Software & subscriptions"], ["Uber", 23.5, null]] as const;
  for (const [i, [desc, amt, cat]] of exp.entries())
    await db.insert(schema.transactions).values({ businessId: mm, date: d(-3 - i * 6), kind: "expense", description: desc, amountCents: Math.round(amt * 100), taxCents: Math.round(amt * 100 * 0.115), categoryId: cat ? cats.get(cat) : null, account: "RBC Visa" });
  await db.insert(schema.transactions).values({ businessId: oac, date: d(-8), kind: "expense", description: "Club SAW venue deposit", amountCents: 50000, taxCents: 5752, categoryId: cats.get("Venue & events"), account: "OAC chequing" });
  await db.insert(schema.transactions).values({ businessId: oac, date: d(-12), kind: "income", description: "Locala presenting sponsorship", amountCents: 282500, taxCents: 32500, categoryId: cats.get("Sponsorships"), account: "OAC chequing" });
  await db.insert(schema.transactions).values({ businessId: cmc, date: d(-6), kind: "expense", description: "Vercel Pro", amountCents: 2800, categoryId: cats.get("Software & subscriptions"), account: "RBC Visa" });

  // OAC community
  const people = [["Priya", "Shah", "express", "member"], ["Marc", "Tremblay", "implied_membership", "member"], ["Jen", "Wong", "express", "member,sponsor"], ["Dan", "Okafor", "implied_inquiry", ""],
    ["Sarah", "Lee", "express", "member"], ["Tom", "Fraser", "none", ""], ["Amélie", "Roy", "express", "member"], ["Kevin", "Brooks", "implied_membership", "member"]] as const;
  const [members, invitees] = await db.select().from(schema.emailLists).where(eq(schema.emailLists.businessId, oac));
  const ev = (await db.insert(schema.events).values({ businessId: oac, name: "Future of Advertising in an AI World", date: d(137), startTime: "18:00", venue: "Club SAW, Ottawa", capacity: 120, ticketPriceCents: 2500, status: "announced" }).returning())[0];
  await db.insert(schema.events).values({ businessId: oac, name: "Winter Social", date: d(32), startTime: "17:30", venue: "Beyond the Pale, Ottawa", capacity: 60, status: "planning" });
  for (const [i, [first, last, consent, tags]] of people.entries()) {
    const [c] = await db.insert(schema.contacts).values({ businessId: oac, firstName: first, lastName: last, email: `${first.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "")}.${last.toLowerCase()}@example.com`,
      tags, consentType: consent, consentDate: consent === "implied_inquiry" ? d(-250) : d(-100), token: token() }).returning();
    await db.insert(schema.listMembers).values({ listId: members.id, contactId: c.id });
    if (tags.includes("member")) await db.insert(schema.memberships).values({ businessId: oac, contactId: c.id, tier: i % 3 ? "Individual" : "Corporate", startDate: d(-340 + i * 20), renewalDate: d(25 - i * 20 + 365 - 340), amountCents: i % 3 ? 7500 : 50000 });
    if (i < 6) await db.insert(schema.registrations).values({ eventId: ev.id, contactId: c.id, paid: i % 2 === 0 });
  }
  await db.insert(schema.sponsorships).values([
    { businessId: oac, sponsorName: "Locala", tier: "Presenting", amountCents: 250000, status: "paid", isPresenting: true, eventId: ev.id },
    { businessId: oac, sponsorName: "AI Digital", tier: "Gold", amountCents: 150000, status: "committed", eventId: ev.id },
    { businessId: oac, sponsorName: "Bell Media", tier: "Silver", amountCents: 75000, status: "prospect" },
  ]);
  const tpl = (await import("../src/lib/email-starters")).STARTERS[0];
  await db.insert(schema.campaigns).values({ businessId: oac, name: "April event announcement", subject: "You're invited: Future of Advertising in an AI World", previewText: "Club SAW, April 29", listId: members.id, html: tpl.html });

  // Social
  const posts = [
    [oac, "Tickets are live for Future of Advertising in an AI World. April 29 at Club SAW, presented by Locala. 🎟️", "linkedin,instagram", 2, 9, "scheduled"],
    [cmc, "10 new events added to the Canadian Marketing Calendar this week, from Halifax to Vancouver. marketingcalendar.ca", "linkedin,x", 1, 8, "scheduled"],
    [mm, "Three things I look for in a programmatic supply audit (a thread).", "linkedin", 4, 10, "scheduled"],
    [cmc, "Organizers: add your event to the calendar for free. marketingcalendar.ca/submit", "linkedin", 8, 11, "scheduled"],
    [oac, "Thanks to everyone who came out to the fall mixer!", "linkedin,instagram", -6, 12, "published"],
    [mm, "CTV supply is getting cleaner. Here's what changed in 2026.", "linkedin", -3, 9, "published"],
    [oac, "Winter Social save-the-date", "instagram", 0, 7, "due"],
  ] as const;
  for (const [b, content, platforms, day, hour, status] of posts)
    await db.insert(schema.socialPosts).values({ businessId: b, content, platforms, scheduledAt: iso(day, hour), status, publishedAt: status === "published" ? iso(day, hour) : null, impressions: status === "published" ? 2400 : null, engagements: status === "published" ? 96 : null });
  await db.insert(schema.socialPosts).values({ businessId: cmc, content: "Draft: year-in-review of Canadian marketing events", platforms: "linkedin" });
  console.log("Demo data added.");
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });

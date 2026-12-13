/* Seeds the businesses, the chart of categories and the OAC email lists. Safe to run more than once. */
import { eq } from "drizzle-orm";
import { db, schema } from "../src/lib/db";

const BUSINESSES = [
  {
    name: "Marcus & Muse Consulting", shortName: "M&M", color: "#7C3AED",
    website: "https://marcusandmuse.ca", email: "aaron@marcusandmuse.com", invoicePrefix: "MM-",
    senderName: "Aaron Foley", senderEmail: "aaron@marcusandmuse.com",
  },
  {
    name: "Ottawa Ad Club", shortName: "OAC", color: "#D4A017",
    website: "https://ottawaadclub.ca", email: "info@ottawaadclub.ca", invoicePrefix: "OAC-",
    senderName: "Ottawa Ad Club", senderEmail: "info@ottawaadclub.ca", replyTo: "info@ottawaadclub.ca",
    logoUrl: "https://ottawaadclub.ca/images/Untitled.png",
  },
  {
    name: "Canadian Marketing Calendar", shortName: "CMC", color: "#C83030",
    website: "https://marketingcalendar.ca", invoicePrefix: "CMC-",
  },
];

const CATEGORIES: [string, "income" | "expense"][] = [
  ["Sales / Fees", "income"], ["Retainers", "income"], ["Sponsorships", "income"], ["Memberships", "income"],
  ["Event tickets", "income"], ["Other income", "income"],
  ["Advertising & marketing", "expense"], ["Software & subscriptions", "expense"], ["Contractors", "expense"],
  ["Professional fees", "expense"], ["Meals & entertainment", "expense"], ["Travel", "expense"],
  ["Venue & events", "expense"], ["Office supplies", "expense"], ["Telephone & internet", "expense"],
  ["Insurance", "expense"], ["Bank & payment fees", "expense"], ["Other expense", "expense"],
];

async function main() {
  for (const b of BUSINESSES) {
    const found = await db.select().from(schema.businesses).where(eq(schema.businesses.shortName, b.shortName));
    if (found.length === 0) await db.insert(schema.businesses).values(b);
    // Fill in details for businesses seeded earlier as placeholders, without overwriting your edits.
    else if (found[0].name === found[0].shortName) await db.update(schema.businesses).set({ name: b.name, website: b.website }).where(eq(schema.businesses.id, found[0].id));
  }
  const cats = await db.select().from(schema.categories);
  for (const [name, kind] of CATEGORIES) {
    if (!cats.some((c) => c.name === name)) await db.insert(schema.categories).values({ name, kind });
  }
  const [oac] = await db.select().from(schema.businesses).where(eq(schema.businesses.shortName, "OAC"));
  if (oac) {
    const lists = await db.select().from(schema.emailLists).where(eq(schema.emailLists.businessId, oac.id));
    for (const [name, description] of [
      ["OAC Members", "Active community members"],
      ["OAC Event Invitees", "Event announcement sends"],
      ["OAC Test", "Aaron only: pre-flight testing"],
    ]) {
      if (!lists.some((l) => l.name === name)) await db.insert(schema.emailLists).values({ businessId: oac.id, name, description });
    }
  }
  console.log("Seeded.");
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });

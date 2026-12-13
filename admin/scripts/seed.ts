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
  { name: "CMC", shortName: "CMC", color: "#2E5E96", invoicePrefix: "CMC-" },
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
    const found = await db.select().from(schema.businesses).where(eq(schema.businesses.name, b.name));
    if (found.length === 0) await db.insert(schema.businesses).values(b);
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

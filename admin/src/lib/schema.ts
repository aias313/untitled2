import { sqliteTable, text, integer, real, primaryKey, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

const id = () => integer("id").primaryKey({ autoIncrement: true });
const createdAt = () => text("created_at").notNull().default(sql`(datetime('now'))`);
const businessId = () =>
  integer("business_id")
    .notNull()
    .references(() => businesses.id, { onDelete: "cascade" });

/** A business or organisation you run: Marcus & Muse, Ottawa Ad Club, CMC... Everything else belongs to one. */
export const businesses = sqliteTable("businesses", {
  id: id(),
  name: text("name").notNull(),
  shortName: text("short_name").notNull(),
  color: text("color").notNull().default("#2E5E96"),
  legalName: text("legal_name"),
  address: text("address"),
  email: text("email"),
  phone: text("phone"),
  website: text("website"),
  taxNumber: text("tax_number"), // GST/HST registration number
  currency: text("currency").notNull().default("CAD"),
  defaultTaxRate: real("default_tax_rate").notNull().default(13),
  taxLabel: text("tax_label").notNull().default("HST"),
  invoicePrefix: text("invoice_prefix").notNull().default("INV-"),
  nextInvoiceNumber: integer("next_invoice_number").notNull().default(1001),
  paymentTermsDays: integer("payment_terms_days").notNull().default(30),
  invoiceNotes: text("invoice_notes"),
  logoUrl: text("logo_url"),
  senderName: text("sender_name"),
  senderEmail: text("sender_email"),
  replyTo: text("reply_to"),
  createdAt: createdAt(),
});

// ---------- CRM ----------

export const clients = sqliteTable(
  "clients",
  {
    id: id(),
    businessId: businessId(),
    name: text("name").notNull(),
    email: text("email"),
    phone: text("phone"),
    website: text("website"),
    address: text("address"),
    status: text("status", { enum: ["lead", "active", "past"] }).notNull().default("active"),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("clients_business").on(t.businessId)],
);

export const CONSENT_TYPES = ["express", "implied_membership", "implied_inquiry", "implied_public", "none"] as const;

export const contacts = sqliteTable(
  "contacts",
  {
    id: id(),
    businessId: businessId(),
    clientId: integer("client_id").references(() => clients.id, { onDelete: "set null" }),
    firstName: text("first_name"),
    lastName: text("last_name"),
    email: text("email"),
    phone: text("phone"),
    title: text("title"),
    tags: text("tags").notNull().default(""), // comma separated
    consentType: text("consent_type", { enum: CONSENT_TYPES }).notNull().default("none"),
    consentDate: text("consent_date"), // YYYY-MM-DD: when consent was given / relationship last active
    consentSource: text("consent_source"),
    unsubscribed: integer("unsubscribed", { mode: "boolean" }).notNull().default(false),
    unsubscribedAt: text("unsubscribed_at"),
    token: text("token").notNull(), // used for unsubscribe links
    lastContact: text("last_contact"),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("contacts_business").on(t.businessId), uniqueIndex("contacts_token").on(t.token)],
);

export const DEAL_STAGES = ["lead", "qualified", "proposal", "won", "lost"] as const;

export const deals = sqliteTable("deals", {
  id: id(),
  businessId: businessId(),
  clientId: integer("client_id").references(() => clients.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  valueCents: integer("value_cents").notNull().default(0),
  stage: text("stage", { enum: DEAL_STAGES }).notNull().default("lead"),
  source: text("source"),
  expectedClose: text("expected_close"),
  notes: text("notes"),
  createdAt: createdAt(),
});

// ---------- Work ----------

export const projects = sqliteTable("projects", {
  id: id(),
  businessId: businessId(),
  clientId: integer("client_id").references(() => clients.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  status: text("status", { enum: ["active", "on_hold", "completed"] }).notNull().default("active"),
  billingType: text("billing_type", { enum: ["hourly", "fixed", "retainer"] }).notNull().default("hourly"),
  hourlyRateCents: integer("hourly_rate_cents").notNull().default(0),
  budgetCents: integer("budget_cents").notNull().default(0),
  startDate: text("start_date"),
  dueDate: text("due_date"),
  description: text("description"),
  createdAt: createdAt(),
});

export const tasks = sqliteTable("tasks", {
  id: id(),
  businessId: businessId(),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  status: text("status", { enum: ["todo", "doing", "done"] }).notNull().default("todo"),
  priority: text("priority", { enum: ["low", "normal", "high"] }).notNull().default("normal"),
  dueDate: text("due_date"),
  notes: text("notes"),
  completedAt: text("completed_at"),
  createdAt: createdAt(),
});

export const timeEntries = sqliteTable("time_entries", {
  id: id(),
  businessId: businessId(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  date: text("date").notNull(),
  minutes: integer("minutes").notNull(),
  description: text("description"),
  billable: integer("billable", { mode: "boolean" }).notNull().default(true),
  invoiceId: integer("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

// ---------- Money ----------

export const INVOICE_STATUSES = ["draft", "sent", "paid", "void"] as const;

export const invoices = sqliteTable("invoices", {
  id: id(),
  businessId: businessId(),
  clientId: integer("client_id").references(() => clients.id, { onDelete: "set null" }),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "set null" }),
  number: text("number").notNull(),
  issueDate: text("issue_date").notNull(),
  dueDate: text("due_date").notNull(),
  status: text("status", { enum: INVOICE_STATUSES }).notNull().default("draft"),
  currency: text("currency").notNull().default("CAD"),
  taxRate: real("tax_rate").notNull().default(13),
  subtotalCents: integer("subtotal_cents").notNull().default(0),
  taxCents: integer("tax_cents").notNull().default(0),
  totalCents: integer("total_cents").notNull().default(0),
  notes: text("notes"),
  publicToken: text("public_token").notNull(),
  sentAt: text("sent_at"),
  paidAt: text("paid_at"),
  createdAt: createdAt(),
});

export const invoiceItems = sqliteTable("invoice_items", {
  id: id(),
  invoiceId: integer("invoice_id")
    .notNull()
    .references(() => invoices.id, { onDelete: "cascade" }),
  description: text("description").notNull(),
  quantity: real("quantity").notNull().default(1),
  unitPriceCents: integer("unit_price_cents").notNull().default(0),
  amountCents: integer("amount_cents").notNull().default(0),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const categories = sqliteTable("categories", {
  id: id(),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["income", "expense"] }).notNull(),
});

export const transactions = sqliteTable(
  "transactions",
  {
    id: id(),
    businessId: businessId(),
    date: text("date").notNull(),
    kind: text("kind", { enum: ["income", "expense"] }).notNull(),
    description: text("description").notNull(),
    payee: text("payee"),
    amountCents: integer("amount_cents").notNull(), // gross, always positive
    taxCents: integer("tax_cents").notNull().default(0), // sales tax portion of the gross
    categoryId: integer("category_id").references(() => categories.id, { onDelete: "set null" }),
    account: text("account"),
    invoiceId: integer("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    importHash: text("import_hash"),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("tx_business_date").on(t.businessId, t.date), uniqueIndex("tx_import_hash").on(t.importHash)],
);

// ---------- Marketing: social ----------

export const PLATFORMS = ["instagram", "facebook", "linkedin", "tiktok", "x", "threads", "youtube", "bluesky"] as const;

export const socialPosts = sqliteTable("social_posts", {
  id: id(),
  businessId: businessId(),
  content: text("content").notNull(),
  mediaUrls: text("media_urls").notNull().default(""), // one per line
  link: text("link"),
  platforms: text("platforms").notNull().default(""), // comma separated
  scheduledAt: text("scheduled_at"), // ISO datetime (UTC)
  status: text("status", { enum: ["draft", "scheduled", "due", "published", "failed"] }).notNull().default("draft"),
  publishedAt: text("published_at"),
  error: text("error"),
  impressions: integer("impressions"),
  engagements: integer("engagements"),
  clicks: integer("clicks"),
  notes: text("notes"),
  createdAt: createdAt(),
});

// ---------- Marketing: email ----------

export const emailLists = sqliteTable("email_lists", {
  id: id(),
  businessId: businessId(),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: createdAt(),
});

export const listMembers = sqliteTable(
  "list_members",
  {
    listId: integer("list_id")
      .notNull()
      .references(() => emailLists.id, { onDelete: "cascade" }),
    contactId: integer("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    addedAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.listId, t.contactId] })],
);

export const emailTemplates = sqliteTable("email_templates", {
  id: id(),
  businessId: businessId(),
  name: text("name").notNull(),
  subject: text("subject"),
  html: text("html").notNull().default(""),
  createdAt: createdAt(),
});

export const CAMPAIGN_STATUSES = ["draft", "scheduled", "sending", "sent"] as const;

export const campaigns = sqliteTable("campaigns", {
  id: id(),
  businessId: businessId(),
  name: text("name").notNull(),
  subject: text("subject").notNull().default(""),
  previewText: text("preview_text"),
  fromName: text("from_name"),
  fromEmail: text("from_email"),
  replyTo: text("reply_to"),
  listId: integer("list_id").references(() => emailLists.id, { onDelete: "set null" }),
  html: text("html").notNull().default(""),
  status: text("status", { enum: CAMPAIGN_STATUSES }).notNull().default("draft"),
  updatedAt: text("updated_at").notNull().default(sql`(datetime('now'))`),
  testSentAt: text("test_sent_at"),
  testSentTo: text("test_sent_to"),
  scheduledAt: text("scheduled_at"),
  sentAt: text("sent_at"),
  createdAt: createdAt(),
});

export const campaignSends = sqliteTable(
  "campaign_sends",
  {
    id: id(),
    campaignId: integer("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    contactId: integer("contact_id").references(() => contacts.id, { onDelete: "set null" }),
    email: text("email").notNull(),
    status: text("status", { enum: ["queued", "sending", "sent", "failed"] }).notNull().default("queued"),
    error: text("error"),
    token: text("token").notNull(),
    sentAt: text("sent_at"),
    openedAt: text("opened_at"),
    clickedAt: text("clicked_at"),
  },
  (t) => [index("sends_campaign").on(t.campaignId, t.status), uniqueIndex("sends_token").on(t.token)],
);

// ---------- Community: events, memberships, sponsorships ----------

export const events = sqliteTable("events", {
  id: id(),
  businessId: businessId(),
  name: text("name").notNull(),
  date: text("date").notNull(),
  startTime: text("start_time"),
  venue: text("venue"),
  description: text("description"),
  capacity: integer("capacity"),
  ticketPriceCents: integer("ticket_price_cents").notNull().default(0),
  status: text("status", { enum: ["planning", "announced", "completed", "cancelled"] }).notNull().default("planning"),
  createdAt: createdAt(),
});

export const registrations = sqliteTable(
  "registrations",
  {
    id: id(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    contactId: integer("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["registered", "attended", "no_show", "cancelled"] }).notNull().default("registered"),
    paid: integer("paid", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("registration_unique").on(t.eventId, t.contactId)],
);

export const memberships = sqliteTable("memberships", {
  id: id(),
  businessId: businessId(),
  contactId: integer("contact_id")
    .notNull()
    .references(() => contacts.id, { onDelete: "cascade" }),
  tier: text("tier").notNull(),
  status: text("status", { enum: ["active", "lapsed", "cancelled"] }).notNull().default("active"),
  startDate: text("start_date").notNull(),
  renewalDate: text("renewal_date"),
  amountCents: integer("amount_cents").notNull().default(0),
  createdAt: createdAt(),
});

export const sponsorships = sqliteTable("sponsorships", {
  id: id(),
  businessId: businessId(),
  clientId: integer("client_id").references(() => clients.id, { onDelete: "set null" }),
  eventId: integer("event_id").references(() => events.id, { onDelete: "set null" }),
  sponsorName: text("sponsor_name").notNull(),
  tier: text("tier").notNull(),
  amountCents: integer("amount_cents").notNull().default(0),
  status: text("status", { enum: ["prospect", "committed", "invoiced", "paid"] }).notNull().default("prospect"),
  isPresenting: integer("is_presenting", { mode: "boolean" }).notNull().default(false),
  notes: text("notes"),
  createdAt: createdAt(),
});

# Business Admin

One private admin for running Marcus & Muse, the Ottawa Ad Club, the Canadian Marketing Calendar and anything else you add.
It is built to replace:

| Tool | Replaced by |
|---|---|
| **Bonsai** | Clients, Contacts, Pipeline, Projects, Tasks, Time, Invoices |
| **Wave** | Transactions (bank CSV import, categories, GST/HST split), Reports (P&L, sales tax, CSV export) |
| **Metricool** | Social: calendar, multi-network composer with character limits, scheduling, results |
| **Brevo** | Email campaigns, lists, templates, CASL consent tracking, unsubscribe, open/click stats |
| **OAC / Canadian Marketing Calendar** | Events and registrations, Members and renewals, Sponsors (with one-click invoicing) |

Everything belongs to a **business**. The switcher at the top filters every page to one business, or
shows all of them together; the Overview then breaks revenue, expenses and receivables down by business.

## Run it locally

Needs Node 20+.

```bash
cd admin
npm install
cp .env.example .env        # set ADMIN_PASSWORD, SESSION_SECRET, CRON_SECRET
npm run db:push             # creates the tables (SQLite file in data/)
npm run db:seed             # M&M, OAC, CMC, the categories and the OAC email lists
npm run dev                 # http://localhost:3000
npm run worker              # optional, in a second terminal: sends scheduled email and posts
```

Then open **Settings** and fill in each business: mailing address (required in every marketing email by
CASL, and printed on invoices), GST/HST number, invoice prefix and next number, sender email.

## How the pieces work

**Invoices.** Numbered per business, tax rate and terms from its settings. Create from scratch, from a
project's unbilled time, or from a committed sponsorship. "Preview / PDF" prints a clean invoice; "Copy
client link" gives a read-only page the client can open without logging in. Emailing sends that link.
"Mark paid" books the income and the HST collected into Transactions, so the books stay in step.

**Books.** Import a bank or card CSV (date, description, amount, or debit/credit columns). Re-importing the
same file skips rows already in. A merchant you've categorised before gets the same category next time,
and "Categorise by keyword" clears the rest in bulk. Put the GST/HST paid in the Tax column to count it as an
input tax credit. Reports show profit and loss, net sales tax owing for any year or quarter, and export CSV
for your accountant.

**Email.** Campaigns go to a named list, never to typed-in addresses, and every person gets their own copy.
Before the Send button appears, the pre-send checks must pass, including a test email sent *after the last
edit*. Recipients are filtered by CASL consent: express consent never expires, membership / existing-relationship
consent lasts 2 years from the last activity, inquiry consent 6 months, and unsubscribed people are always
excluded. Every email gets the sender identification and a working unsubscribe link (and the one-click
`List-Unsubscribe` header Gmail and Yahoo require). Renewing a member refreshes their consent date.
Contacts import from Brevo/Mailchimp/Bonsai CSV exports, matched by email so nothing is duplicated.

**Social.** Write once, pick networks, see the character budget for each, schedule. When a post is due it is
sent as JSON to `SOCIAL_WEBHOOK_URL` (a Zapier, Make or n8n webhook that posts to the networks), or, without
a webhook, it shows in "Ready to post" with a copy button. Record impressions and engagement per post.

## Configuration

| Variable | |
|---|---|
| `ADMIN_PASSWORD` | Your login password |
| `SESSION_SECRET` | Random string, 32+ characters |
| `APP_URL` | Public URL, used in invoice, unsubscribe and tracking links |
| `DATABASE_URL`, `DATABASE_AUTH_TOKEN` | `file:./data/admin.db` locally; a [Turso](https://turso.tech) URL + token in production |
| `SMTP_URL` | e.g. `smtps://user:pass@email-smtp.ca-central-1.amazonaws.com:465`. Empty = emails are only logged |
| `SOCIAL_WEBHOOK_URL` | Optional publishing webhook |
| `CRON_SECRET` | Protects `/api/cron` |
| `TEST_EMAIL` | Optional default address for campaign test sends |
| `TZ_NAME` | Defaults to `America/Toronto` |

## Deploy

Vercel: import the repo with **Root Directory = `admin`**, add the variables above (with a Turso database, since
Vercel has no persistent disk), then run `npm run db:push && npm run db:seed` once against that database.
`vercel.json` calls `/api/cron` every minute (per-minute crons need a Pro plan; on Hobby, point an external
cron such as cron-job.org at `/api/cron` with the `Authorization: Bearer $CRON_SECRET` header).

Any Node host (Railway, Fly, a VPS) also works: `npm run build && npm start`, plus `npm run worker` for scheduling,
and the SQLite file on a persistent volume.

## Not built yet

- Online card payments on invoices (Stripe), and recurring invoices
- Proposals and contracts with e-signature
- Automatic bank feeds (today: CSV import) and receipt photo upload
- Direct network APIs for social publishing and pulling analytics (today: webhook + manual results)
- Drag-and-drop email builder (today: HTML editor with live preview and branded starters)
- Automations (welcome series, renewal reminders) and more than one user login
- One-shot importers for full Bonsai / Wave history (contacts and bank CSVs import today)

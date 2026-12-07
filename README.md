# Sales CRM — distribution / trading (Cambodia)

> **Also in this repo:** `cafe-pos/`, the Acacia Cambodia Cafe POS. See `cafe-pos/README.md`.

Next.js 14 + Supabase (Postgres, Auth, RLS). Black & white UI with dark/light mode, English/Khmer, and USD/KHR.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
```

**Demo mode** is used when no Supabase keys are set. Data is kept in your browser's localStorage and seeded with sample data. You can log in as:
- Admin: `admin@demo.com` / `demo1234`
- Sales Executive: `sales@demo.com` / `demo1234` (limited permissions, Royal Rice brand hidden, assigned customers only)

Settings → General → *Reset demo data* starts the demo over.

## Go live on Supabase

1. Create a Supabase project and run `supabase/schema.sql` in the SQL Editor.
2. Copy `.env.example` to `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. Sign up. The **first account becomes Admin**. Add staff in Settings → Users & Permissions.
4. Turn on MFA (TOTP) in Supabase Auth so users can enable 2-factor login in Settings → Security.
5. Deploy to Vercel (or any Node host) with the same two env vars.

## Database updates
When the app gets new features that need new tables, run the matching file from `supabase/migrations/` once in Supabase → SQL Editor:
- `002_documents_layouts.sql` — invoices, receipts, delivery notes and saved layouts.
- `004_customer_contact.sql` — contact person on customers.
- `005_customer_logo.sql` — optional customer logo (postcards).
- `006_branding_logo.sql` — logo and brand colour on the login screen.
- `007_staff_photos.sql` — profile photos for staff.
- `008_live_team.sql` — team comments & @mentions, live updates, team leaderboard, customer portal (accept quotes online).
- `009_new_look.sql` — photo storage for slides, and the theme and slides on the login page.
- `003_public_branding.sql` — company name/look on the login screen and installed app; staff logins.
- `012_collections.sql` — fabric collections (Brand → Collection → Design, colours inside a design, collection prices with per-design overrides) and the legal name for the copyright line.
- `013_fabric_samples.sql` — fabric sample books and hangers: stock per collection, who has which sample, return-by dates; uses the Samples permission (run after 012).
- `014_samples_discontinued.sql` — mark sample books and hangers discontinued (run after 013).
- `015_design_details.sql` — width and composition for each design (run after 014).
- (Updates 010 and 011 belonged to an earlier Samples books module that was removed. You don't need them; if you already ran them, their tables are simply unused.)

## Where things are

| Area | Path |
|---|---|
| Dashboard (filters, KPIs, charts, drag/drop widgets) | `app/(app)/page.tsx` |
| Customers, profile, timeline, tasks, map pin | `app/(app)/customers/…` |
| Year-over-Year comparison | `app/(app)/customers/compare` |
| Postcards (A6, PNG/PDF, batch, share link, Telegram/email) | `app/(app)/postcards`, `components/Postcard.tsx`, `app/share/[token]` |
| Excel/CSV import (mapping templates, preview, duplicates, undo) | `app/(app)/import` |
| Products + PDF/OCR price-list import with diff and price history | `app/(app)/products`, `lib/pdfTable.ts` |
| Quotations: A4 grid editor | `components/GridEditor.tsx`, `lib/grid.ts`, `app/(app)/quotations` |
| Orders, deliveries, payments | `app/(app)/orders` |
| Settings: rates, permissions matrix, visibility, targets, labels, 2FA | `app/(app)/settings` |
| Activity log | `app/(app)/audit` |
| Fabric samples: books and hangers given to customers, stock, who doesn't have the newest book | `app/(app)/samples`, `components/Samples.tsx` |
| Collections, designs and colours | `app/(app)/products/…`, `lib/catalog.ts` |
| Data layer (Supabase or demo) | `lib/db.ts` |
| Schema and RLS | `supabase/schema.sql` |

## Known limitations
- **Cost price**: Postgres RLS works on rows, not columns. Hiding cost from staff is done in the app. For strict hiding, move `cost` into a separate table with its own policy.
- **Postcard share links** in demo mode only open in the same browser. They work everywhere once Supabase is connected.
- **Telegram/email** sharing uses Telegram's share link and `mailto:`. Sending straight from a Telegram bot needs a bot token and a server function.
- **Grid formulas** support `+ - * /`, `SUM/AVG/MIN/MAX/COUNT(range)`, cell references, and `RATE`.

## Fabric samples
- **Sample books and hangers**: count how many you have for each collection. A hanger can be for one design or the whole collection.
- **Give a sample** to a customer from the Samples page, the customer's page or the collection page, with an optional return-by date. Stock goes down by one; mark it Returned (stock goes back up) or Lost.
- **Overdue returns** show in the notification bell.
- **Who doesn't have the newest book**: regular customers (bought in the last 12 months) who haven't received the newest collection's book, biggest buyers first.
- Staff need the **Samples** permission (Settings → Company → Team). Update 013 gives it to existing staff.

# Acacia Cambodia Cafe — café POS (free cloud)

Point of sale for the café in front of the Acacia Cambodia showroom (coffee + a fabric library): touch POS for phone or tablet, dollars + riel + KHQR,
printable receipts, tables, menu with photos, ingredient stock with low-stock alerts, staff and QR check-in,
expenses, day closing (cash count + Z-report), reports with Excel export, a customer Mini App (scan the QR and order),
and a daily report on Telegram. English and Khmer.

## Try it (no setup)

```bash
cd cafe-pos
npm install
npm run dev          # http://localhost:3100 → "Live demo"
```
With no keys, everything runs as a **live demo** stored in this browser (sample café, 45 days of sales).
Staff check-in PINs in the demo: Sokha 1111, Dara 2222, Srey Neang 3333, Vibol 4444.

## Go live for free

| Piece | Free service |
|---|---|
| Database, login, live updates | [Supabase](https://supabase.com) free plan |
| Website + daily Telegram job | [Vercel](https://vercel.com) Hobby plan |

1. Create a Supabase project → **SQL Editor** → paste and run `supabase/schema.sql`.
2. Copy `.env.example` to `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Project Settings → API).
3. Deploy to Vercel with **Root directory = `cafe-pos`** and the same two env vars. For the evening Telegram report, also set
   `CRON_SECRET` (any random text, 24+ characters) and store its SHA-256 in Supabase (see `private_config` in `supabase/schema.sql`).
   `vercel.json` runs the job at 13:00 UTC = 20:00 Cambodia. Turn **off** Vercel's Deployment Protection, or customers scanning a QR get a Vercel login page.
   In Supabase → Authentication → URL Configuration, set the **Site URL** to your Vercel address so confirmation emails link back to the café.
4. Sign up → **Create my café**. You are the owner. Staff sign up and join with the shop code (Settings → Team); they start as Cashier.
5. Settings → Money & payments: exchange rate and your Bakong ID for KHQR (scan the preview with your bank app first).
6. Mini App → print the table QR codes and the staff check-in QR.

## How it works

- `supabase/schema.sql` — one `records` table (JSON per screen) scoped by shop with Row Level Security; public functions for the Mini App
  (`public_menu`, `place_order`, which takes prices from the menu, never from the phone) and staff check-in (`staff_checkin`).
- `lib/db.ts` — same API for demo (localStorage) and cloud; `lib/store.tsx` — app state with live updates.
- `lib/khqr.ts` — KHQR (EMVCo) code with the amount; `lib/telegram.ts` — report text; `app/api/cron/daily` — evening job.
- Screens live in `app/(app)/…`; the public Mini App is `app/m/[shop]`, and staff check-in is `app/checkin/[shop]`.

Notes: paying an order takes the recipe's ingredients out of stock. Voiding a paid order does not put them back.
Check-in uses a 4-digit PIN, so it is meant for the shop's own tablet or phone, not for strict security.

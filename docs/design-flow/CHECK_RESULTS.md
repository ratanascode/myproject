# Results: full CRM check (14 Dec 2026)

## What was checked
- **33 page views** at iPhone and computer size, in 8 look combinations (Lavender/Monochrome, light/dark, English/Khmer): no crashes, no console errors, no sideways scrolling.
- **60+ actions** run end to end: login, customers, notes, follow-ups, products, collections, samples, quotations (new, quick on phone, PDF, share link, duplicate, convert), orders (payment, receipt, invoice, delivery note), documents, sales, reports, monthly review, monthly reports, postcards, data import and undo, PDF imports, price list PDF, Excel live link, settings, backups, activity log, menu.
- **Live database**, read only: data checks plus Supabase's security and speed advice.

## Fixed
| Problem | Fix |
|---|---|
| Duplicate on a quotation opened "Quotation not found"; online the copy kept the original's date and "accepted" stamp | Copy is a clean new draft |
| Every page (and the login page) loaded the Excel reader, ~137 KB compressed | Loads only when a file is read or synced |
| Display settings said "company default (Monochrome)" while Lavender was in use | Shows the right theme |
| Monthly review slides cut off on iPhone | Slides fit the screen |
| Products note squeezed into a narrow column on iPhone | Text and buttons stack |
| Order and quote numbers broke over 3 lines | Kept on one line |

## Speed (4G phone, slower processor)
| | Time |
|---|---|
| Login page appears | 0.75 s |
| Log in → Dashboard numbers | 1.0 s |
| Other pages | 0.35–0.6 s |

Page code shrank about 150 KB on every page (login 359 → 164 KB, orders 336 → 190 KB, quotation 364 → 220 KB).

## For Ratana to do
1. **Run database update 18** (`supabase/migrations/018_security_speed.sql`) in Supabase → SQL Editor. It blocks logged-out visitors from internal functions, speeds up access checks and adds indexes. No data changes.
2. **Excel file:** 5 rows have an empty TOTAL (2 in 2026: BAI2026/07/0064 Sarasota, BAI2026/09/0087 Actress); 5 rows from 2023 appear twice with no design name. Fix them in Excel if they are mistakes.
3. **4 orders** are not counted in sales: open each and tap "Record as sales".
4. Optional: "leaked password protection" in Supabase needs a paid plan; skip it.

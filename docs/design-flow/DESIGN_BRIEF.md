# Design brief: full CRM check

## Goal
Every function in the CRM works, shows the right numbers, looks consistent and feels fast, on iPhone and computer.

## Who uses it
- **Ratana (admin):** quotes on the phone, reports to management on the computer.
- **Sales staff:** see only their own customers and sales.

## What "no errors" means
1. **Works:** no crashes, every button saves, imports and the Excel link finish.
2. **Right numbers:** Dashboard, reports and Excel exports agree with the Excel file; nothing counted twice.
3. **Looks right:** one style across pages, in light and dark mode, Lavender and Monochrome, English and Khmer; nothing cut off on a phone.
4. **Fast:** pages open quickly on the phone; no long freezes.

## Format
- Automated walkthrough of every page and action, at phone and computer size.
- Read-only checks of the live database.
- Fixes published in batches, then a short list of what changed.

## Constraints
- Live data: read only; any data change is listed for Ratana to do or approve.
- No paid services. Personal details stay private.
- Database updates are run by Ratana in Supabase.
- Keep the current house style (tokens in `app/globals.css`).

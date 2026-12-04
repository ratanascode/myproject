-- =====================================================================
-- Update 5: optional logo for each customer (used on postcards).
-- Run once in Supabase → SQL Editor. Safe to run again.
-- =====================================================================
alter table customers add column if not exists logo text;
notify pgrst, 'reload schema';

-- =====================================================================
-- Update 7: profile photos for staff.
-- Run once in Supabase → SQL Editor. Safe to run again.
-- =====================================================================
alter table profiles add column if not exists avatar text;
notify pgrst, 'reload schema';

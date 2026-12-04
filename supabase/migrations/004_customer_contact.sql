-- =====================================================================
-- Update 4: "Contact person" for customers.
-- Run once in Supabase → SQL Editor. Safe to run again.
-- =====================================================================
alter table customers add column if not exists contact_person text;
notify pgrst, 'reload schema';

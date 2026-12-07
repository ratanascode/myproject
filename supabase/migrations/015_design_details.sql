-- =====================================================================
-- Update 15: width and composition for each design
-- Run once in Supabase → SQL Editor, after update 14. Safe to run again.
-- =====================================================================
alter table products add column if not exists width_cm numeric;      -- usable width in cm
alter table products add column if not exists composition text;      -- e.g. "62% Recycled Polypropylene, 38% Recycled Polyester"
notify pgrst, 'reload schema';

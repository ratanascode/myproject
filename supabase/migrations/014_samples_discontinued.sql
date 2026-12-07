-- =====================================================================
-- Update 14: discontinued sample books and hangers
--   * sample_stock.discontinued: true = discontinued, false = still current,
--     empty = decided by the app (discontinued when the collection is not on the price list)
-- Run once in Supabase → SQL Editor, after update 13. Safe to run again.
-- =====================================================================
alter table sample_stock add column if not exists discontinued boolean;
notify pgrst, 'reload schema';

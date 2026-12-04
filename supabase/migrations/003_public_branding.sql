-- =====================================================================
-- Update 3: show your company name and look on the login screen and in the
-- installed app (before anyone logs in), and let every user add to the
-- Activity Log. Run once in Supabase → SQL Editor. Safe to run again.
-- =====================================================================

-- Only the company name, tagline, app name and background look are public.
-- Address, phone, prices, terms and everything else stay private.
create or replace function public_branding() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((
    select jsonb_build_object(
      'company', jsonb_build_object('name', value->'company'->>'name', 'tagline', value->'company'->>'tagline'),
      'labels', jsonb_build_object('app_name', value->'labels'->'app_name'),
      'appearance', value->'appearance')
    from settings where id = 'app'), '{}'::jsonb)
$$;
grant execute on function public_branding() to anon, authenticated;

-- Everyone may read the Activity Log lines they wrote themselves
-- (Admins and people with Activity Log access still see everything).
drop policy if exists al_sel on audit_log;
create policy al_sel on audit_log for select to authenticated using (crm_can('audit','view') or user_id = auth.uid()::text);

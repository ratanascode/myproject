-- =====================================================================
-- Update 6: show your logo and brand colour on the login screen.
-- Run once in Supabase → SQL Editor. Safe to run again.
-- =====================================================================
create or replace function public_branding() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((
    select jsonb_build_object(
      'company', jsonb_build_object('name', value->'company'->>'name', 'tagline', value->'company'->>'tagline', 'logo', value->'company'->>'logo'),
      'labels', jsonb_build_object('app_name', value->'labels'->'app_name'),
      'appearance', value->'appearance',
      'brand_color', value->>'brand_color')
    from settings where id = 'app'), '{}'::jsonb)
$$;
grant execute on function public_branding() to anon, authenticated;

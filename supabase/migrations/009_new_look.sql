-- =====================================================================
-- Update 9: the new look
--   * a "media" folder in Supabase Storage for slide photos (fast to load)
--   * the login page can show your theme and login slides before anyone logs in
-- Run once in Supabase → SQL Editor. Safe to run again.
-- =====================================================================

-- public folder for photos used on slides (anyone can view, only admins can add or remove)
insert into storage.buckets (id, name, public) values ('media', 'media', true)
on conflict (id) do update set public = true;
drop policy if exists media_read on storage.objects;
create policy media_read on storage.objects for select using (bucket_id = 'media');
drop policy if exists media_add on storage.objects;
create policy media_add on storage.objects for insert to authenticated with check (bucket_id = 'media' and public.crm_can('settings', 'edit'));
drop policy if exists media_remove on storage.objects;
create policy media_remove on storage.objects for delete to authenticated using (bucket_id = 'media' and public.crm_can('settings', 'edit'));

-- what the login page may show before anyone logs in
create or replace function public_branding() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((
    select jsonb_build_object(
      'company', jsonb_build_object('name', value->'company'->>'name', 'tagline', value->'company'->>'tagline', 'logo', value->'company'->>'logo'),
      'labels', jsonb_build_object('app_name', value->'labels'->'app_name'),
      'appearance', value->'appearance',
      'brand_color', value->>'brand_color',
      'skin', value->>'skin',
      'login_slides', value->'slides'->'login')
    from settings where id = 'app'), '{}'::jsonb)
$$;
grant execute on function public_branding() to anon, authenticated;

notify pgrst, 'reload schema';

-- =====================================================================
-- Update 12: fabric collections
--   * collections (Brand → Collection → Design); designs keep their colours inside
--   * a design uses its collection's price unless it has its own
--   * the legal company name for the copyright line on the login page
--   * the supplier's collection code and launch date
-- Run in Supabase → SQL Editor. Safe to run again (run it again if you ran an earlier copy).
-- =====================================================================

create table if not exists collections (
  id text primary key default gen_random_uuid()::text,
  brand text not null,
  name text not null,
  use text,                      -- Upholstery, Drapery, Blackout or Sheers
  price numeric,                 -- the collection price; designs use it unless they have their own
  unit text,
  notes text,
  active boolean default true,
  created_at timestamptz default now(),
  updated_at timestamptz
);
create index if not exists collections_brand on collections (lower(brand));
-- the supplier's collection code and when it was launched (newest first for "who doesn't have the newest book")
alter table collections add column if not exists code text;
alter table collections add column if not exists launched text;   -- "2016-04", or "2025" when only the year is known
alter table collections enable row level security;
drop policy if exists co_sel on collections;
create policy co_sel on collections for select to authenticated using (crm_brand_ok(brand));
drop policy if exists co_ins on collections;
create policy co_ins on collections for insert to authenticated with check (crm_can('products','create'));
drop policy if exists co_upd on collections;
create policy co_upd on collections for update to authenticated using (crm_can('products','edit'));
drop policy if exists co_del on collections;
create policy co_del on collections for delete to authenticated using (crm_can('products','delete'));

-- designs (the products table): collection, colours inside, use, own price or the collection's
alter table products add column if not exists collection_id text references collections(id) on delete set null;
alter table products add column if not exists colours jsonb not null default '[]';
alter table products add column if not exists use text;
alter table products add column if not exists price_own boolean not null default true;
alter table products alter column sku set default '';
create index if not exists products_collection on products (collection_id);

grant select, insert, update, delete on collections to authenticated;

-- live updates for the new tables
do $$ declare t text; begin
  foreach t in array array['collections'] loop
    begin execute format('alter publication supabase_realtime add table %I', t);
    exception when duplicate_object then null; when undefined_object then null; end;
  end loop;
end $$;

-- what the login page may show before anyone logs in (adds the legal name for the copyright line)
create or replace function public_branding() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((
    select jsonb_build_object(
      'company', jsonb_build_object('name', value->'company'->>'name', 'tagline', value->'company'->>'tagline', 'logo', value->'company'->>'logo', 'legal_name', value->'company'->>'legal_name'),
      'labels', jsonb_build_object('app_name', value->'labels'->'app_name'),
      'appearance', value->'appearance',
      'brand_color', value->>'brand_color',
      'skin', value->>'skin',
      'login_slides', value->'slides'->'login')
    from settings where id = 'app'), '{}'::jsonb)
$$;
grant execute on function public_branding() to anon, authenticated;

notify pgrst, 'reload schema';

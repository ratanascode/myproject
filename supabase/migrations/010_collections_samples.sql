-- =====================================================================
-- Update 10: fabric collections and sample books
--   * collections (Brand → Collection → Design); designs keep their colours inside
--   * a design uses its collection's price unless it has its own
--   * sample books and hangers: stock and who has which sample
--   * the legal company name for the copyright line on the login page
-- Run once in Supabase → SQL Editor. Safe to run again.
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

-- sample books and hangers in stock
create table if not exists sample_stock (
  id text primary key default gen_random_uuid()::text,
  kind text not null check (kind in ('book','hanger')),
  collection_id text references collections(id) on delete cascade,
  product_id text references products(id) on delete set null,   -- a hanger for one design; empty = the whole collection
  in_stock int not null default 0,
  low_at int not null default 2,
  notes text,
  created_at timestamptz default now()
);
alter table sample_stock enable row level security;
drop policy if exists ss_sel on sample_stock;
create policy ss_sel on sample_stock for select to authenticated using (true);
drop policy if exists ss_upd on sample_stock;
create policy ss_upd on sample_stock for update to authenticated using (crm_can('customers','view'));
drop policy if exists ss_ins on sample_stock;
create policy ss_ins on sample_stock for insert to authenticated with check (crm_can('products','edit') or crm_can('products','create'));
drop policy if exists ss_del on sample_stock;
create policy ss_del on sample_stock for delete to authenticated using (crm_can('products','delete'));

-- samples given to customers
create table if not exists samples (
  id text primary key default gen_random_uuid()::text,
  stock_id text references sample_stock(id) on delete set null,
  kind text not null check (kind in ('book','hanger')),
  collection_id text references collections(id) on delete set null,
  product_id text references products(id) on delete set null,
  customer_id text references customers(id) on delete cascade,
  qty int not null default 1,
  given_on date not null default current_date,
  given_by text,
  return_by date,
  status text not null default 'out' check (status in ('out','returned','lost')),
  returned_on date,
  note text,
  created_at timestamptz default now()
);
create index if not exists samples_customer on samples (customer_id);
create index if not exists samples_collection on samples (collection_id);
alter table samples enable row level security;
drop policy if exists sa_sel on samples;
create policy sa_sel on samples for select to authenticated using (crm_cust_ok(customer_id));
drop policy if exists sa_ins on samples;
create policy sa_ins on samples for insert to authenticated with check (crm_cust_ok(customer_id));
drop policy if exists sa_upd on samples;
create policy sa_upd on samples for update to authenticated using (crm_cust_ok(customer_id));
drop policy if exists sa_del on samples;
create policy sa_del on samples for delete to authenticated using (crm_is_admin() or given_by = auth.uid()::text);

grant select, insert, update, delete on collections, sample_stock, samples to authenticated;

-- live updates for the new tables
do $$ declare t text; begin
  foreach t in array array['collections','samples','sample_stock'] loop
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

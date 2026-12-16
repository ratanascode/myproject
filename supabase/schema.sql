-- =====================================================================
-- Sales CRM — Supabase schema with Row-Level Security
-- Run in Supabase Dashboard → SQL Editor (once, on a new project).
-- The first user who signs up becomes Admin automatically.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- tables ----------
create table if not exists profiles (
  id text primary key,                       -- = auth.users.id
  email text not null,
  name text not null default '',
  role text not null default 'staff' check (role in ('admin','staff')),
  title text,
  avatar text,
  permissions jsonb not null default '{}'::jsonb,   -- { module: ["view","create","edit","delete","export"] }
  visibility jsonb not null default '{"hidden_brands":[],"hidden_customers":[],"hidden_groups":[],"show_cost":false,"show_margin":false,"show_company_totals":false,"only_assigned":true}'::jsonb,
  prefs jsonb default '{}'::jsonb,
  active boolean not null default true,
  created_at timestamptz default now()
);

create table if not exists settings (id text primary key, value jsonb not null, created_at timestamptz default now());
create table if not exists exchange_rates (id text primary key default gen_random_uuid()::text, effective_date date not null, rate numeric not null, note text, created_by text, created_at timestamptz default now());

create table if not exists customers (
  id text primary key default gen_random_uuid()::text,
  name text not null, company text, contact_person text, logo text, phone text, telegram text, email text, address text,
  lat double precision, lng double precision, group_name text, assigned_to text references profiles(id) on delete set null,
  payment_terms text, credit_limit numeric default 0, notes text, tags text[] default '{}', created_at timestamptz default now()
);

create table if not exists products (
  id text primary key default gen_random_uuid()::text,
  brand text not null, sku text not null, name text not null, description text, unit text,
  price numeric not null default 0, cost numeric, active boolean default true, updated_at timestamptz, created_at timestamptz default now()
);
create index if not exists products_sku on products (lower(sku));
create table if not exists price_history (id text primary key default gen_random_uuid()::text, product_id text references products(id) on delete cascade, sku text, old_price numeric, new_price numeric, changed_at timestamptz default now(), created_at timestamptz default now());
create table if not exists group_prices (id text primary key default gen_random_uuid()::text, product_id text references products(id) on delete cascade, group_name text not null, price numeric not null, created_at timestamptz default now());

create table if not exists sales (
  id text primary key default gen_random_uuid()::text,
  invoice_no text, date date not null, customer_id text references customers(id) on delete cascade, customer_name text,
  brand text not null, product text, sku text, qty numeric default 1, unit_price numeric, amount numeric not null, cost numeric,
  sales_person text references profiles(id) on delete set null, rate numeric not null default 4100,
  import_id text, order_id text, created_at timestamptz default now()
);
create index if not exists sales_date on sales(date);
create index if not exists sales_customer on sales(customer_id);
create index if not exists sales_brand on sales(brand);

create table if not exists imports (id text primary key default gen_random_uuid()::text, filename text, kind text, uploaded_by text, uploaded_by_name text, row_count int, created_ids text[] default '{}', backup jsonb default '[]', undone boolean default false, created_at timestamptz default now());
create table if not exists import_templates (id text primary key default gen_random_uuid()::text, name text, kind text, mapping jsonb, created_at timestamptz default now());

create table if not exists quotations (
  id text primary key default gen_random_uuid()::text, number text not null, customer_id text references customers(id) on delete set null,
  date date not null, valid_until date, status text not null default 'draft', total numeric default 0, rate numeric not null,
  grid jsonb not null, created_by text, sales_person text, updated_at timestamptz, created_at timestamptz default now()
);
create table if not exists orders (
  id text primary key default gen_random_uuid()::text, number text not null, quotation_id text references quotations(id) on delete set null,
  customer_id text references customers(id) on delete cascade, date date not null, items jsonb default '[]', total numeric default 0, rate numeric not null,
  delivery_status text default 'pending', delivery_due date, delivered_at date, payment_due date, paid_amount numeric default 0,
  sales_person text, notes text, created_at timestamptz default now()
);
create table if not exists activities (id text primary key default gen_random_uuid()::text, customer_id text references customers(id) on delete cascade, type text, text text, amount numeric, date date, by text, by_name text, created_at timestamptz default now());
create table if not exists tasks (id text primary key default gen_random_uuid()::text, customer_id text references customers(id) on delete cascade, title text, due date, done boolean default false, assigned_to text, created_at timestamptz default now());
create table if not exists targets (id text primary key default gen_random_uuid()::text, user_id text references profiles(id) on delete cascade, year int, month int, amount numeric, created_at timestamptz default now());
create table if not exists share_links (id text primary key default gen_random_uuid()::text, token text unique not null, kind text, payload jsonb, expires_at timestamptz, created_at timestamptz default now());
create table if not exists audit_log (id text primary key default gen_random_uuid()::text, user_id text, user_name text, action text, entity text, entity_id text, details text, at timestamptz default now(), created_at timestamptz default now());

-- ---------- permission helpers ----------
create or replace function crm_me() returns profiles language sql stable security definer set search_path = public as
$$ select * from profiles where id = auth.uid()::text and active $$;

create or replace function crm_is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select role = 'admin' from profiles where id = auth.uid()::text and active), false) $$;

create or replace function crm_can(module text, lvl text) returns boolean language sql stable security definer set search_path = public as
$$ select crm_is_admin() or coalesce((select (permissions -> module) ? lvl from profiles where id = auth.uid()::text and active), false) $$;

create or replace function crm_brand_ok(b text) returns boolean language sql stable security definer set search_path = public as
$$ select crm_is_admin() or coalesce((select not ((visibility -> 'hidden_brands') ? b) from profiles where id = auth.uid()::text and active), false) $$;

create or replace function crm_cust_ok(cid text) returns boolean language sql stable security definer set search_path = public as
$$
  select crm_is_admin() or exists (
    select 1 from profiles p join customers c on c.id = cid
    where p.id = auth.uid()::text and p.active
      and not ((p.visibility -> 'hidden_customers') ? c.id)
      and not (coalesce(c.group_name,'') <> '' and (p.visibility -> 'hidden_groups') ? c.group_name)
      and (not coalesce((p.visibility ->> 'only_assigned')::boolean, true) or c.assigned_to = p.id)
  )
$$;

-- new auth user → profile (first user = admin)
create or replace function crm_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, name, role, permissions)
  values (new.id::text, new.email, split_part(new.email, '@', 1),
          case when not exists (select 1 from profiles) then 'admin' else 'staff' end,
          '{"dashboard":["view"],"customers":["view"],"quotations":["view","create"]}'::jsonb)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function crm_new_user();

-- staff cannot raise their own role/permissions/visibility
create or replace function crm_guard_profile() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not crm_is_admin() and (new.role is distinct from old.role or new.permissions is distinct from old.permissions
     or new.visibility is distinct from old.visibility or new.active is distinct from old.active) then
    raise exception 'Only an Admin can change roles and permissions';
  end if;
  return new;
end $$;
drop trigger if exists guard_profile on profiles;
create trigger guard_profile before update on profiles for each row execute function crm_guard_profile();

-- public, read-only access to a single share link by token
create or replace function get_share(p_token text) returns setof share_links language sql stable security definer set search_path = public as
$$ select * from share_links where token = p_token and (expires_at is null or expires_at > now()) $$;
grant execute on function get_share(text) to anon, authenticated;

-- ---------- RLS ----------
do $$ declare t text; begin
  foreach t in array array['profiles','settings','exchange_rates','customers','products','price_history','group_prices','sales','imports','import_templates','quotations','orders','activities','tasks','targets','share_links','audit_log']
  loop execute format('alter table %I enable row level security', t); end loop;
end $$;

-- profiles
create policy p_sel on profiles for select to authenticated using (true);
create policy p_ins on profiles for insert to authenticated with check (crm_is_admin());
create policy p_upd on profiles for update to authenticated using (crm_is_admin() or id = auth.uid()::text);
create policy p_del on profiles for delete to authenticated using (crm_is_admin());

-- settings & rates
create policy s_sel on settings for select to authenticated using (true);
create policy s_all on settings for all to authenticated using (crm_can('settings','edit')) with check (crm_can('settings','edit'));
create policy r_sel on exchange_rates for select to authenticated using (true);
create policy r_all on exchange_rates for all to authenticated using (crm_can('settings','edit')) with check (crm_can('settings','edit'));

-- customers
create policy c_sel on customers for select to authenticated using (crm_cust_ok(id));
create policy c_ins on customers for insert to authenticated with check (crm_can('customers','create') or crm_can('import','create'));
create policy c_upd on customers for update to authenticated using (crm_can('customers','edit') and crm_cust_ok(id));
create policy c_del on customers for delete to authenticated using (crm_can('customers','delete') and crm_cust_ok(id));

-- products (cost hiding for staff without show_cost is enforced in the app; see README)
create policy pr_sel on products for select to authenticated using (crm_brand_ok(brand));
create policy pr_ins on products for insert to authenticated with check (crm_can('products','create'));
create policy pr_upd on products for update to authenticated using (crm_can('products','edit'));
create policy pr_del on products for delete to authenticated using (crm_can('products','delete'));
create policy ph_sel on price_history for select to authenticated using (true);
create policy ph_ins on price_history for insert to authenticated with check (crm_can('products','edit') or crm_can('products','create'));
create policy gp_sel on group_prices for select to authenticated using (true);
create policy gp_all on group_prices for all to authenticated using (crm_can('products','edit')) with check (crm_can('products','edit'));

-- sales
create policy sa_sel on sales for select to authenticated using (crm_brand_ok(brand) and crm_cust_ok(customer_id));
create policy sa_ins on sales for insert to authenticated with check (crm_can('import','create') or crm_can('orders','create'));
create policy sa_upd on sales for update to authenticated using (crm_can('import','edit'));
create policy sa_del on sales for delete to authenticated using (crm_can('import','delete') or crm_can('import','edit'));

-- imports
create policy im_all on imports for all to authenticated using (crm_can('import','view')) with check (crm_can('import','create'));
create policy it_all on import_templates for all to authenticated using (crm_can('import','view') or crm_can('products','create')) with check (crm_can('import','create') or crm_can('products','create'));

-- quotations & orders
create policy q_sel on quotations for select to authenticated using (crm_can('quotations','view') and (customer_id is null or crm_cust_ok(customer_id)));
create policy q_ins on quotations for insert to authenticated with check (crm_can('quotations','create'));
create policy q_upd on quotations for update to authenticated using (crm_can('quotations','edit') or (crm_can('orders','create') and crm_can('quotations','view')));
create policy q_del on quotations for delete to authenticated using (crm_can('quotations','delete'));
create policy o_sel on orders for select to authenticated using (crm_cust_ok(customer_id));
create policy o_ins on orders for insert to authenticated with check (crm_can('orders','create'));
create policy o_upd on orders for update to authenticated using (crm_can('orders','edit'));
create policy o_del on orders for delete to authenticated using (crm_can('orders','delete'));

-- timeline & tasks
create policy a_sel on activities for select to authenticated using (crm_cust_ok(customer_id));
create policy a_ins on activities for insert to authenticated with check (crm_cust_ok(customer_id));
create policy a_mod on activities for delete to authenticated using (crm_is_admin() or by = auth.uid()::text);
create policy t_sel on tasks for select to authenticated using (crm_cust_ok(customer_id));
create policy t_ins on tasks for insert to authenticated with check (crm_cust_ok(customer_id));
create policy t_upd on tasks for update to authenticated using (crm_cust_ok(customer_id));
create policy t_del on tasks for delete to authenticated using (crm_is_admin() or assigned_to = auth.uid()::text);

-- targets
create policy tg_sel on targets for select to authenticated using (crm_is_admin() or user_id = auth.uid()::text);
create policy tg_all on targets for all to authenticated using (crm_is_admin()) with check (crm_is_admin());

-- share links (public read only through get_share)
create policy sh_ins on share_links for insert to authenticated with check (crm_can('postcards','export'));
create policy sh_sel on share_links for select to authenticated using (crm_is_admin());
create policy sh_del on share_links for delete to authenticated using (crm_is_admin());

-- audit log: append-only
create policy al_ins on audit_log for insert to authenticated with check (user_id = auth.uid()::text);
create policy al_sel on audit_log for select to authenticated using (crm_can('audit','view'));

-- default settings row & rate
insert into settings (id, value) values ('app', '{}'::jsonb) on conflict do nothing;
insert into exchange_rates (effective_date, rate, note) select '2025-01-01', 4100, 'Default rate' where not exists (select 1 from exchange_rates);

-- ---------- table access for logged-in users ----------
-- Newer Supabase projects don't grant table access automatically; Row-Level Security above still decides which rows each user sees.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
grant execute on function get_share(text) to anon;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;

-- profiles for any users created before this script ran (first one becomes Admin)
insert into profiles (id, email, name, role, permissions)
select u.id::text, u.email, split_part(u.email, '@', 1),
       case when not exists (select 1 from profiles) and u.id = (select id from auth.users order by created_at limit 1) then 'admin' else 'staff' end,
       '{"dashboard":["view"],"customers":["view"],"quotations":["view","create"]}'::jsonb
from auth.users u
where not exists (select 1 from profiles p where p.id = u.id::text)
order by u.created_at;


create table if not exists documents (
  id text primary key default gen_random_uuid()::text,
  kind text not null check (kind in ('invoice','receipt','delivery_note')),
  number text not null,
  order_id text references orders(id) on delete set null,
  customer_id text references customers(id) on delete set null,
  date date not null,
  grid jsonb not null,
  rate numeric not null default 4100,
  total numeric default 0,
  amount numeric,
  created_by text,
  created_at timestamptz default now(),
  updated_at timestamptz
);
create index if not exists documents_order on documents(order_id);

create table if not exists layouts (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  kind text not null check (kind in ('quotation','invoice','receipt','delivery_note')),
  grid jsonb not null,
  is_default boolean default false,
  created_by text,
  created_at timestamptz default now()
);

alter table documents enable row level security;
alter table layouts enable row level security;

drop policy if exists d_sel on documents;
drop policy if exists d_ins on documents;
drop policy if exists d_upd on documents;
drop policy if exists d_del on documents;
create policy d_sel on documents for select to authenticated using (crm_can('orders','view') and (customer_id is null or crm_cust_ok(customer_id)));
create policy d_ins on documents for insert to authenticated with check (crm_can('orders','create') or crm_can('orders','edit'));
create policy d_upd on documents for update to authenticated using (crm_can('orders','edit'));
create policy d_del on documents for delete to authenticated using (crm_can('orders','delete'));

drop policy if exists l_sel on layouts;
drop policy if exists l_all on layouts;
create policy l_sel on layouts for select to authenticated using (true);
create policy l_all on layouts for all to authenticated
  using (crm_can('quotations','edit') or crm_can('orders','edit') or crm_can('settings','edit'))
  with check (crm_can('quotations','edit') or crm_can('orders','edit') or crm_can('settings','edit'));

grant select, insert, update, delete on documents, layouts to authenticated;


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


--   * team leaderboard for staff (totals per person only)
--   * customer portal: customers can view and accept a quotation from a private link
-- Run once in Supabase → SQL Editor. Safe to run again.
-- =====================================================================

-- ---------- comments ----------
create table if not exists comments (
  id text primary key default gen_random_uuid()::text,
  entity text not null check (entity in ('customer','quotation','order')),
  entity_id text not null,
  body text not null,
  mentions text[] not null default '{}',
  by text, by_name text,
  created_at timestamptz default now()
);
create index if not exists comments_entity on comments(entity, entity_id);
alter table comments enable row level security;
drop policy if exists cm_sel on comments;
create policy cm_sel on comments for select to authenticated using (
  by = auth.uid()::text or auth.uid()::text = any(mentions) or crm_is_admin() or
  case entity
    when 'customer' then crm_can('customers','view') and crm_cust_ok(entity_id)
    when 'quotation' then exists (select 1 from quotations q where q.id = entity_id)
    when 'order' then exists (select 1 from orders o where o.id = entity_id)
    else false end);
drop policy if exists cm_ins on comments;
create policy cm_ins on comments for insert to authenticated with check (by = auth.uid()::text);
drop policy if exists cm_del on comments;
create policy cm_del on comments for delete to authenticated using (by = auth.uid()::text or crm_is_admin());
grant select, insert, delete on comments to authenticated;

-- ---------- quotations accepted online ----------
alter table quotations add column if not exists accepted_at timestamptz;
alter table quotations add column if not exists accepted_by text;

-- ---------- leaderboard (numbers only, so staff can see the team ranking) ----------
create or replace function crm_leaderboard(p_from date, p_to date) returns table(user_id text, amount numeric)
language sql stable security definer set search_path = public as $$
  select s.sales_person, sum(s.amount) from sales s
  where auth.uid() is not null and s.date between p_from and p_to and s.sales_person is not null
  group by s.sales_person $$;
revoke all on function crm_leaderboard(date, date) from public, anon;
grant execute on function crm_leaderboard(date, date) to authenticated;

-- ---------- customer portal ----------
drop policy if exists sh_ins_quote on share_links;
create policy sh_ins_quote on share_links for insert to authenticated with check (kind = 'quote' and crm_can('quotations','view'));

create or replace function portal_get(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare l share_links; q quotations; cname text; s jsonb;
begin
  select * into l from share_links where token = p_token and kind = 'quote' and (expires_at is null or expires_at > now());
  if not found then return null; end if;
  select * into q from quotations where id = l.payload->>'quotation_id';
  if not found then return null; end if;
  select name into cname from customers where id = q.customer_id;
  select value into s from settings where id = 'app';
  return jsonb_build_object(
    'number', q.number, 'date', q.date, 'valid_until', q.valid_until, 'status', q.status, 'total', q.total, 'rate', q.rate,
    'grid', q.grid, 'accepted_at', q.accepted_at, 'accepted_by', q.accepted_by, 'customer', cname,
    'company', coalesce(s->'company', '{}'::jsonb),
    'documents', (select coalesce(jsonb_agg(jsonb_build_object('kind', d.kind, 'number', d.number, 'date', d.date, 'total', d.total, 'rate', d.rate, 'grid', d.grid) order by d.date desc), '[]'::jsonb)
                  from documents d join orders o on o.id = d.order_id where o.quotation_id = q.id));
end $$;

create or replace function portal_accept(p_token text, p_name text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare l share_links; q quotations; who text := left(coalesce(nullif(trim(p_name), ''), 'Customer'), 80);
begin
  select * into l from share_links where token = p_token and kind = 'quote' and (expires_at is null or expires_at > now());
  if not found then raise exception 'This link is not valid any more. Please ask us for a new one.'; end if;
  select * into q from quotations where id = l.payload->>'quotation_id' for update;
  if not found then raise exception 'This quotation no longer exists.'; end if;
  if q.status not in ('draft', 'sent') then return jsonb_build_object('status', q.status); end if;
  if q.valid_until is not null and q.valid_until < current_date then raise exception 'This quotation has expired. Please ask us for an updated one.'; end if;
  update quotations set status = 'accepted', accepted_at = now(), accepted_by = who, updated_at = now() where id = q.id;
  insert into audit_log (user_id, user_name, action, entity, entity_id, details) values ('portal', who, 'edit', 'quotation', q.id, q.number || ' accepted online by the customer');
  return jsonb_build_object('status', 'accepted');
end $$;
revoke all on function portal_get(text) from public;
revoke all on function portal_accept(text, text) from public;
grant execute on function portal_get(text) to anon, authenticated;
grant execute on function portal_accept(text, text) to anon, authenticated;

-- ---------- live updates (Supabase Realtime) ----------
do $$ declare t text; begin
  foreach t in array array['orders','quotations','activities','tasks','customers','documents','comments'] loop
    begin execute format('alter publication supabase_realtime add table %I', t);
    exception when duplicate_object then null; when undefined_object then null; end;
  end loop;
end $$;

notify pgrst, 'reload schema';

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

-- ---------- Fabric collections (same as migrations/012_collections.sql) ----------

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
-- update 15: usable width (cm) and composition of each design
alter table products add column if not exists width_cm numeric;
alter table products add column if not exists composition text;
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

-- ---------- Fabric sample books and hangers (same as migrations/013_fabric_samples.sql) ----------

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
create index if not exists sample_stock_collection on sample_stock (collection_id);
-- update 14: true = discontinued, false = current, empty = the app decides (not on the price list = discontinued)
alter table sample_stock add column if not exists discontinued boolean;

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

alter table sample_stock enable row level security;
alter table samples enable row level security;

-- stock: everyone with Samples sees it; giving a sample takes one out of stock, so "create" may update the count
drop policy if exists ss_sel on sample_stock;
create policy ss_sel on sample_stock for select to authenticated using (crm_can('samples','view'));
drop policy if exists ss_ins on sample_stock;
create policy ss_ins on sample_stock for insert to authenticated with check (crm_can('samples','edit') or crm_can('samples','create'));
drop policy if exists ss_upd on sample_stock;
create policy ss_upd on sample_stock for update to authenticated using (crm_can('samples','edit') or crm_can('samples','create'));
drop policy if exists ss_del on sample_stock;
create policy ss_del on sample_stock for delete to authenticated using (crm_can('samples','delete'));

-- samples given: staff who only see their own customers only see those customers' samples
drop policy if exists sa_sel on samples;
create policy sa_sel on samples for select to authenticated using (crm_can('samples','view') and crm_cust_ok(customer_id));
drop policy if exists sa_ins on samples;
create policy sa_ins on samples for insert to authenticated with check (crm_can('samples','create') and crm_cust_ok(customer_id));
drop policy if exists sa_upd on samples;
create policy sa_upd on samples for update to authenticated using ((crm_can('samples','edit') or given_by = auth.uid()::text) and crm_cust_ok(customer_id));
drop policy if exists sa_del on samples;
create policy sa_del on samples for delete to authenticated using (crm_can('samples','delete') or given_by = auth.uid()::text);

grant select, insert, update, delete on sample_stock, samples to authenticated;

-- everyone already in the team gets the Samples page (admins always have it); change it in Settings → Company → Team
-- (the guard that stops staff changing their own permissions is paused for this one update)
alter table profiles disable trigger guard_profile;
update profiles set permissions = coalesce(permissions, '{}'::jsonb) || jsonb_build_object('samples', jsonb_build_array('view','create','edit','export'))
where role <> 'admin' and not (coalesce(permissions, '{}'::jsonb) ? 'samples');
alter table profiles enable trigger guard_profile;

-- new team members get the Samples page from the start
create or replace function crm_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, name, role, permissions)
  values (new.id::text, new.email, split_part(new.email, '@', 1),
          case when not exists (select 1 from profiles) then 'admin' else 'staff' end,
          '{"dashboard":["view"],"customers":["view"],"quotations":["view","create"],"samples":["view","create","edit","export"]}'::jsonb)
  on conflict (id) do nothing;
  return new;
end $$;

-- live updates
do $$ declare t text; begin
  foreach t in array array['samples','sample_stock'] loop
    begin execute format('alter publication supabase_realtime add table %I', t);
    exception when duplicate_object then null; when undefined_object then null; end;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ---------- update 16: customer merges (see migrations/016_customer_merges.sql) ----------
create table if not exists customer_merges (
  id text primary key default gen_random_uuid()::text,
  old_id text not null,                                   -- the merged-away customer's id
  old_name text not null,                                 -- its name as it was
  name_key text not null,                                 -- that name, normalised (lower case, no spaces/punctuation, no "Co., Ltd.")
  into_id text references customers(id) on delete cascade, -- the customer it was merged into
  merged_by text,
  merged_at timestamptz default now(),
  created_at timestamptz default now()
);
create index if not exists customer_merges_key on customer_merges (name_key);
create index if not exists customer_merges_old on customer_merges (old_id);
alter table customer_merges enable row level security;
drop policy if exists cmg_sel on customer_merges;
create policy cmg_sel on customer_merges for select to authenticated using (true);
drop policy if exists cmg_ins on customer_merges;
create policy cmg_ins on customer_merges for insert to authenticated with check (crm_can('customers','delete'));
drop policy if exists cmg_upd on customer_merges;
create policy cmg_upd on customer_merges for update to authenticated using (crm_can('customers','delete'));
drop policy if exists cmg_del on customer_merges;
create policy cmg_del on customer_merges for delete to authenticated using (crm_is_admin());
grant select, insert, update, delete on customer_merges to authenticated;

create or replace function crm_merge_customers(p_keep text, p_others text[], p_aliases jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not crm_can('customers', 'delete') then raise exception 'Merging needs permission to delete customers.'; end if;
  if p_keep is null or coalesce(array_length(p_others, 1), 0) = 0 or p_keep = any(p_others) then raise exception 'Choose one customer to keep and at least one to merge into it.'; end if;
  if not exists (select 1 from customers where id = p_keep) then raise exception 'The customer to keep no longer exists.'; end if;
  if not crm_cust_ok(p_keep) or exists (select 1 from unnest(p_others) o where not crm_cust_ok(o)) then raise exception 'You can only merge customers you can see.'; end if;

  -- everything that belongs to the duplicates moves to the kept customer
  update sales      set customer_id = p_keep where customer_id = any(p_others);
  update quotations set customer_id = p_keep where customer_id = any(p_others);
  update orders     set customer_id = p_keep where customer_id = any(p_others);
  update activities set customer_id = p_keep where customer_id = any(p_others);   -- notes, calls, visits
  update tasks      set customer_id = p_keep where customer_id = any(p_others);   -- follow-ups on the calendar
  if to_regclass('public.documents') is not null then execute 'update documents set customer_id = $1 where customer_id = any($2)' using p_keep, p_others; end if;   -- invoices, receipts, delivery notes
  if to_regclass('public.samples') is not null then execute 'update samples set customer_id = $1 where customer_id = any($2)' using p_keep, p_others; end if;       -- sample books and hangers
  if to_regclass('public.comments') is not null then execute 'update comments set entity_id = $1 where entity = ''customer'' and entity_id = any($2)' using p_keep, p_others; end if;

  -- earlier merges into these customers now point at the kept one; then log this merge
  update customer_merges set into_id = p_keep where into_id = any(p_others);
  insert into customer_merges (old_id, old_name, name_key, into_id, merged_by)
    select a->>'old_id', a->>'old_name', a->>'name_key', p_keep, auth.uid()::text
    from jsonb_array_elements(coalesce(p_aliases, '[]'::jsonb)) a;

  delete from customers where id = any(p_others);
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function crm_merge_customers(text, text[], jsonb) to authenticated;

notify pgrst, 'reload schema';

-- ---------- update 17: monthly reports (see migrations/017_monthly_reports.sql) ----------
create table if not exists payments (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  customer_id text references customers(id) on delete set null,
  customer_name text,                 -- the name as written on the collection sheet
  amount numeric not null,            -- USD
  method text,                        -- cash, bank transfer, ABA…
  invoice_no text,
  order_id text references orders(id) on delete set null,
  note text,
  recorded_by text,
  created_at timestamptz default now()
);
create index if not exists payments_date on payments (date);
create index if not exists payments_customer on payments (customer_id);
alter table payments enable row level security;
drop policy if exists pay_sel on payments;
create policy pay_sel on payments for select to authenticated using (crm_can('orders','view') and (customer_id is null or crm_cust_ok(customer_id)));
drop policy if exists pay_ins on payments;
create policy pay_ins on payments for insert to authenticated with check (crm_can('orders','edit'));
drop policy if exists pay_upd on payments;
create policy pay_upd on payments for update to authenticated using (crm_can('orders','edit'));
drop policy if exists pay_del on payments;
create policy pay_del on payments for delete to authenticated using (crm_can('orders','delete') or crm_is_admin());
grant select, insert, update, delete on payments to authenticated;

create table if not exists expense_claims (
  id text primary key default gen_random_uuid()::text,
  user_id text not null,              -- the employee (profiles.id)
  date date not null,
  category text not null,             -- Petrol, Toll & Parking, … Others
  amount numeric not null,            -- USD (for riel: amount_khr / rate)
  amount_khr numeric,                 -- what was paid in riel, if any
  rate numeric,                       -- riel per dollar used for this line (4000)
  remarks text,
  created_at timestamptz default now()
);
create index if not exists expense_claims_user_date on expense_claims (user_id, date);
alter table expense_claims enable row level security;
drop policy if exists ec_sel on expense_claims;
create policy ec_sel on expense_claims for select to authenticated using (user_id = auth.uid()::text or crm_is_admin());
drop policy if exists ec_ins on expense_claims;
create policy ec_ins on expense_claims for insert to authenticated with check (user_id = auth.uid()::text or crm_is_admin());
drop policy if exists ec_upd on expense_claims;
create policy ec_upd on expense_claims for update to authenticated using (user_id = auth.uid()::text or crm_is_admin());
drop policy if exists ec_del on expense_claims;
create policy ec_del on expense_claims for delete to authenticated using (user_id = auth.uid()::text or crm_is_admin());
grant select, insert, update, delete on expense_claims to authenticated;

-- merging customers (update 16) also moves payments
create or replace function crm_merge_customers(p_keep text, p_others text[], p_aliases jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not crm_can('customers', 'delete') then raise exception 'Merging needs permission to delete customers.'; end if;
  if p_keep is null or coalesce(array_length(p_others, 1), 0) = 0 or p_keep = any(p_others) then raise exception 'Choose one customer to keep and at least one to merge into it.'; end if;
  if not exists (select 1 from customers where id = p_keep) then raise exception 'The customer to keep no longer exists.'; end if;
  if not crm_cust_ok(p_keep) or exists (select 1 from unnest(p_others) o where not crm_cust_ok(o)) then raise exception 'You can only merge customers you can see.'; end if;
  update sales      set customer_id = p_keep where customer_id = any(p_others);
  update quotations set customer_id = p_keep where customer_id = any(p_others);
  update orders     set customer_id = p_keep where customer_id = any(p_others);
  update activities set customer_id = p_keep where customer_id = any(p_others);
  update tasks      set customer_id = p_keep where customer_id = any(p_others);
  if to_regclass('public.documents') is not null then execute 'update documents set customer_id = $1 where customer_id = any($2)' using p_keep, p_others; end if;
  if to_regclass('public.samples') is not null then execute 'update samples set customer_id = $1 where customer_id = any($2)' using p_keep, p_others; end if;
  if to_regclass('public.payments') is not null then execute 'update payments set customer_id = $1 where customer_id = any($2)' using p_keep, p_others; end if;
  if to_regclass('public.comments') is not null then execute 'update comments set entity_id = $1 where entity = ''customer'' and entity_id = any($2)' using p_keep, p_others; end if;
  if to_regclass('public.customer_merges') is not null then
    update customer_merges set into_id = p_keep where into_id = any(p_others);
    insert into customer_merges (old_id, old_name, name_key, into_id, merged_by)
      select a->>'old_id', a->>'old_name', a->>'name_key', p_keep, auth.uid()::text from jsonb_array_elements(coalesce(p_aliases, '[]'::jsonb)) a;
  end if;
  delete from customers where id = any(p_others);
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function crm_merge_customers(text, text[], jsonb) to authenticated;

notify pgrst, 'reload schema';

-- ---------- update 18: security and speed (see migrations/018_security_speed.sql) ----------
-- 1. internal functions: logged-in users only (they are used by the access rules)
do $$
declare f text;
begin
  foreach f in array array[
    'crm_brand_ok(text)', 'crm_can(text, text)', 'crm_cust_ok(text)', 'crm_is_admin()', 'crm_me()',
    'crm_merge_customers(text, text[], jsonb)'
  ] loop
    if to_regprocedure('public.' || f) is not null then
      execute format('revoke execute on function public.%s from public, anon', f);
      execute format('grant execute on function public.%s to authenticated', f);
    end if;
  end loop;
  -- trigger functions run by the database itself: nobody needs to call them directly
  foreach f in array array['crm_guard_profile()', 'crm_new_user()'] loop
    if to_regprocedure('public.' || f) is not null then
      execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    end if;
  end loop;
end $$;

-- 2. access rules: (select auth.uid()) is worked out once per request
alter policy a_mod on activities using (crm_is_admin() or by = (select auth.uid())::text);
alter policy al_ins on audit_log with check (user_id = (select auth.uid())::text);
alter policy al_sel on audit_log using (crm_can('audit', 'view') or user_id = (select auth.uid())::text);
alter policy cm_del on comments using (by = (select auth.uid())::text or crm_is_admin());
alter policy cm_ins on comments with check (by = (select auth.uid())::text);
alter policy cm_sel on comments using (
  by = (select auth.uid())::text or (select auth.uid())::text = any (mentions) or crm_is_admin() or
  case entity
    when 'customer' then crm_can('customers', 'view') and crm_cust_ok(entity_id)
    when 'quotation' then exists (select 1 from quotations q where q.id = comments.entity_id)
    when 'order' then exists (select 1 from orders o where o.id = comments.entity_id)
    else false
  end);
alter policy ec_del on expense_claims using (user_id = (select auth.uid())::text or crm_is_admin());
alter policy ec_ins on expense_claims with check (user_id = (select auth.uid())::text or crm_is_admin());
alter policy ec_sel on expense_claims using (user_id = (select auth.uid())::text or crm_is_admin());
alter policy ec_upd on expense_claims using (user_id = (select auth.uid())::text or crm_is_admin());
alter policy p_upd on profiles using (crm_is_admin() or id = (select auth.uid())::text);
alter policy sm_upd on sample_moves using (crm_can('samples', 'edit') or (by = (select auth.uid())::text and crm_can('samples', 'create')));
alter policy sa_del on samples using (crm_can('samples', 'delete') or given_by = (select auth.uid())::text);
alter policy sa_upd on samples using ((crm_can('samples', 'edit') or given_by = (select auth.uid())::text) and crm_cust_ok(customer_id));
alter policy tg_sel on targets using (crm_is_admin() or user_id = (select auth.uid())::text);
alter policy t_del on tasks using (crm_is_admin() or assigned_to = (select auth.uid())::text);

-- 3. indexes on the links between tables
create index if not exists ix_activities_customer on activities (customer_id);
create index if not exists ix_customer_merges_into on customer_merges (into_id);
create index if not exists ix_customers_assigned on customers (assigned_to);
create index if not exists ix_documents_customer on documents (customer_id);
create index if not exists ix_group_prices_product on group_prices (product_id);
create index if not exists ix_orders_customer on orders (customer_id);
create index if not exists ix_orders_quotation on orders (quotation_id);
create index if not exists ix_payments_order on payments (order_id);
create index if not exists ix_price_history_product on price_history (product_id);
create index if not exists ix_quotations_customer on quotations (customer_id);
create index if not exists ix_sales_person on sales (sales_person);
create index if not exists ix_sales_order on sales (order_id);
create index if not exists ix_sample_stock_product on sample_stock (product_id);
create index if not exists ix_samples_product on samples (product_id);
create index if not exists ix_samples_stock on samples (stock_id);
create index if not exists ix_targets_user on targets (user_id);
create index if not exists ix_tasks_customer on tasks (customer_id);

notify pgrst, 'reload schema';

-- ================================================================ 019_stock_price.sql
-- 019: Stock & Price for every branch
--   * a price list per country (its own currency), uploaded by each branch
--   * branch logins: they see ONLY Stock & Price with their own country's prices,
--     never customers, sales, quotations, products (cost prices) or anything else.
-- Safe to run more than once.

-- ---------------------------------------------------------------- price lists
create table if not exists price_lists (
  id text primary key default gen_random_uuid()::text,
  name text not null,                       -- the country, e.g. Malaysia
  currency text not null default 'USD',     -- ISO code: USD, MYR, THB, VND, LKR, HKD
  symbol text,                              -- shown before prices: $, RM, ฿, ₫, Rs, HK$
  source text not null default 'upload',    -- 'upload' (its own list) or 'products' (our product list prices)
  company text,                             -- name on the customer picture, e.g. the branch's company
  contact text,                             -- phone on the customer picture
  active boolean not null default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create table if not exists price_list_items (
  id text primary key default gen_random_uuid()::text,
  price_list_id text not null references price_lists(id) on delete cascade,
  brand text, collection text, design text, code text,
  price numeric not null, unit text,
  created_at timestamptz default now()
);
create index if not exists ix_price_list_items_list on price_list_items(price_list_id);

insert into price_lists (id, name, currency, symbol, source) values
  ('kh', 'Cambodia', 'USD', '$', 'products'),
  ('my', 'Malaysia', 'MYR', 'RM', 'upload'),
  ('th', 'Thailand', 'THB', '฿', 'upload'),
  ('vn', 'Vietnam', 'VND', '₫', 'upload'),
  ('lk', 'Sri Lanka', 'LKR', 'Rs', 'upload'),
  ('hk', 'Hong Kong', 'HKD', 'HK$', 'upload')
on conflict (id) do nothing;

-- ---------------------------------------------------------------- who is a branch login
-- A branch login is a staff profile with visibility.branch_only = true and visibility.price_list = its country.
-- Only an Admin can change visibility (crm_guard_profile), so a branch person cannot widen their own access.
create or replace function crm_branch_only() returns boolean language sql stable security definer set search_path = public as
$$ select not crm_is_admin() and coalesce((select (visibility ->> 'branch_only')::boolean from profiles where id = (select auth.uid())::text and active), false) $$;
create or replace function crm_my_list() returns text language sql stable security definer set search_path = public as
$$ select visibility ->> 'price_list' from profiles where id = (select auth.uid())::text and active $$;
revoke execute on function crm_branch_only() from public, anon;
revoke execute on function crm_my_list() from public, anon;
grant execute on function crm_branch_only() to authenticated;
grant execute on function crm_my_list() to authenticated;

-- ---------------------------------------------------------------- price list rules
alter table price_lists enable row level security;
alter table price_list_items enable row level security;
drop policy if exists pl_sel on price_lists;
drop policy if exists pl_ins on price_lists;
drop policy if exists pl_upd on price_lists;
drop policy if exists pl_del on price_lists;
create policy pl_sel on price_lists for select to authenticated using (not crm_branch_only() or id = crm_my_list());
create policy pl_ins on price_lists for insert to authenticated with check (crm_is_admin() or crm_can('products', 'edit'));
create policy pl_upd on price_lists for update to authenticated
  using (crm_is_admin() or crm_can('products', 'edit') or (crm_can('stock', 'create') and (not crm_branch_only() or id = crm_my_list())));
create policy pl_del on price_lists for delete to authenticated using (crm_is_admin());
drop policy if exists pli_sel on price_list_items;
drop policy if exists pli_ins on price_list_items;
drop policy if exists pli_del on price_list_items;
create policy pli_sel on price_list_items for select to authenticated using (not crm_branch_only() or price_list_id = crm_my_list());
create policy pli_ins on price_list_items for insert to authenticated
  with check (crm_is_admin() or crm_can('products', 'edit') or (crm_can('stock', 'create') and (not crm_branch_only() or price_list_id = crm_my_list())));
create policy pli_del on price_list_items for delete to authenticated
  using (crm_is_admin() or crm_can('products', 'edit') or (crm_can('stock', 'create') and (not crm_branch_only() or price_list_id = crm_my_list())));

-- ---------------------------------------------------------------- branch logins see nothing else
-- A restrictive rule is added to the other rules of each table: for a branch login every read and write is refused.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public'
           and tablename not in ('profiles', 'settings', 'exchange_rates', 'audit_log', 'price_lists', 'price_list_items') loop
    execute format('drop policy if exists branch_block on %I', t);
    execute format('create policy branch_block on %I as restrictive for all to authenticated using (not crm_branch_only()) with check (not crm_branch_only())', t);
  end loop;
end $$;
-- their own profile only; their own login records may be written, none read
drop policy if exists branch_block on profiles;
create policy branch_block on profiles as restrictive for select to authenticated using (not crm_branch_only() or id = (select auth.uid())::text);
drop policy if exists branch_block on audit_log;
create policy branch_block on audit_log as restrictive for select to authenticated using (not crm_branch_only());

-- the sales leaderboard reads sales directly: not for branch logins
create or replace function crm_leaderboard(p_from date, p_to date) returns table(user_id text, amount numeric)
language sql stable security definer set search_path = public as $$
  select s.sales_person, sum(s.amount) from sales s
  where auth.uid() is not null and not crm_branch_only() and s.date between p_from and p_to and s.sales_person is not null
  group by s.sales_person $$;

-- ================================================================ 020_price_list_privacy.sql
-- 020: each country's prices are seen only by that country's people; only an Admin sees every country.
-- Every person has one country (Settings → Team). Staff with no country set are Cambodia ('kh');
-- a branch login with no country sees no prices. Run after 019. Safe to run more than once.

-- the person's country: the one set for them, else Cambodia (not for a branch login)
create or replace function crm_my_list() returns text language sql stable security definer set search_path = public as
$$ select coalesce(visibility ->> 'price_list', case when coalesce((visibility ->> 'branch_only')::boolean, false) then null else 'kh' end)
   from profiles where id = (select auth.uid())::text and active $$;
revoke execute on function crm_my_list() from public, anon;
grant execute on function crm_my_list() to authenticated;

-- countries: an Admin sees and changes all; everyone else sees only their own
drop policy if exists pl_sel on price_lists;
drop policy if exists pl_ins on price_lists;
drop policy if exists pl_upd on price_lists;
drop policy if exists pl_del on price_lists;
create policy pl_sel on price_lists for select to authenticated using (crm_is_admin() or id = crm_my_list());
create policy pl_ins on price_lists for insert to authenticated with check (crm_is_admin());
create policy pl_upd on price_lists for update to authenticated
  using (crm_is_admin() or (id = crm_my_list() and (crm_can('stock', 'create') or crm_can('products', 'edit'))));
create policy pl_del on price_lists for delete to authenticated using (crm_is_admin());

-- prices: an Admin sees all; everyone else only their own country's, and only they may upload it
drop policy if exists pli_sel on price_list_items;
drop policy if exists pli_ins on price_list_items;
drop policy if exists pli_del on price_list_items;
create policy pli_sel on price_list_items for select to authenticated using (crm_is_admin() or price_list_id = crm_my_list());
create policy pli_ins on price_list_items for insert to authenticated
  with check (crm_is_admin() or (price_list_id = crm_my_list() and (crm_can('stock', 'create') or crm_can('products', 'edit'))));
create policy pli_del on price_list_items for delete to authenticated
  using (crm_is_admin() or (price_list_id = crm_my_list() and (crm_can('stock', 'create') or crm_can('products', 'edit'))));

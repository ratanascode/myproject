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

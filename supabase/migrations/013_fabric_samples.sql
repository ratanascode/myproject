-- =====================================================================
-- Update 13: fabric sample books and hangers
--   * sample_stock: how many sample books / hangers you have for each collection
--     (a hanger can be for one design, or for the whole collection)
--   * samples: which customer has which book or hanger, with a return-by date
--   * uses the "Samples" permission (Settings → Company → Team)
-- Run once in Supabase → SQL Editor, after update 12. Safe to run again.
-- The old Samples books tables (sample_books, sample_moves, sample_customers),
-- if you created them with updates 10 and 11, are left as they are; the app no longer uses them.
-- =====================================================================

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

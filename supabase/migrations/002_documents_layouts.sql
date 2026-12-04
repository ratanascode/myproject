-- =====================================================================
-- Update 2: invoices, receipts, delivery notes and saved layouts.
-- Run once in Supabase → SQL Editor → New query → paste → Run.
-- Safe to run again.
-- =====================================================================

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

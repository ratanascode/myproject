-- =====================================================================
-- Update 11: Samples has its own customer list
--   * sample_customers: schools, teachers and shops that receive samples,
--     kept separate from the CRM customers
--   * sample records now point to this list (not to CRM customers)
--   * anyone with the Samples permission sees every sample record
-- Run once in Supabase → SQL Editor, after update 10. Safe to run again.
-- =====================================================================

create table if not exists sample_customers (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  company text, contact_person text, phone text, email text, address text, notes text,
  active boolean not null default true,
  created_at timestamptz default now()
);
create index if not exists sample_customers_name on sample_customers(lower(name));

alter table sample_customers enable row level security;
drop policy if exists sc_sel on sample_customers;
create policy sc_sel on sample_customers for select to authenticated using (crm_can('samples','view'));
drop policy if exists sc_ins on sample_customers;
create policy sc_ins on sample_customers for insert to authenticated with check (crm_can('samples','create'));
drop policy if exists sc_upd on sample_customers;
create policy sc_upd on sample_customers for update to authenticated using (crm_can('samples','edit') or crm_can('samples','create'));
drop policy if exists sc_del on sample_customers;
create policy sc_del on sample_customers for delete to authenticated using (crm_can('samples','delete'));
grant select, insert, update, delete on sample_customers to authenticated;

-- records made before this update pointed at CRM customers: copy those customers into the
-- Samples list (same id, so nothing else changes). The CRM customers themselves are not touched.
insert into sample_customers (id, name, company, contact_person, phone, email, address)
select c.id, c.name, c.company, c.contact_person, c.phone, c.email, c.address
from customers c where c.id in (select distinct customer_id from sample_moves where customer_id is not null)
on conflict (id) do nothing;

alter table sample_moves drop constraint if exists sample_moves_customer_id_fkey;
alter table sample_moves add constraint sample_moves_customer_id_fkey foreign key (customer_id) references sample_customers(id) on delete set null;

-- sample records no longer follow the CRM's "only my customers" rule
drop policy if exists sm_sel on sample_moves;
create policy sm_sel on sample_moves for select to authenticated using (crm_can('samples','view'));

do $$ begin
  begin execute 'alter publication supabase_realtime add table sample_customers';
  exception when duplicate_object then null; when undefined_object then null; end;
end $$;

notify pgrst, 'reload schema';

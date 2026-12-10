-- =====================================================================
-- Update 17: monthly reports (Collection and Employee Claim Form)
-- Run once in Supabase → SQL Editor, after update 16. Safe to run again.
--
-- payments        money received from customers: the monthly Collection report.
--                 "Record payment" on an order adds one too.
-- expense_claims  each person's expense lines: the monthly Employee Claim Form.
-- Also: merging customers now moves their payments as well.
-- =====================================================================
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

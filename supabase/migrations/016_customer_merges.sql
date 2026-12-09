-- =====================================================================
-- Update 16: merging duplicate customers properly
-- Run once in Supabase → SQL Editor, after update 15. Safe to run again.
--
-- 1. customer_merges: a log of every customer that was merged away (its id, its name and
--    the customer it went into). Imports and the live Excel link read it, so a merged-away
--    name (e.g. "SBH FURNITURE") goes to the kept customer instead of creating it again.
-- 2. crm_merge_customers(): moves every record of the duplicates to the kept customer and
--    deletes the duplicates in ONE transaction: all of it happens, or none of it.
-- =====================================================================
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

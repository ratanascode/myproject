-- =====================================================================
-- Update 8: live team features
--   * team comments with @mentions
--   * live updates (new orders, payments, comments appear without reloading)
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

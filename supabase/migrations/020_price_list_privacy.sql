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

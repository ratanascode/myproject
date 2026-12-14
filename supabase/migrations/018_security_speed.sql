-- =====================================================================
-- Update 18: tighter security and faster access checks
-- Run once in Supabase → SQL Editor, after update 17. Safe to run again.
--
-- 1. Visitors who are not logged in can no longer call the CRM's internal
--    functions (the public quotation and postcard links keep working).
-- 2. Access rules check "who is logged in" once per request instead of once
--    per row (Supabase's performance advice).
-- 3. Indexes on the links between tables, so lookups stay fast as data grows.
-- Nothing in your data changes.
-- =====================================================================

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

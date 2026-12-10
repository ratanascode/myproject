-- Café POS — run once in Supabase → SQL Editor (free plan is enough).
-- One "records" table holds every screen's data as JSON, scoped to a shop with Row Level Security.

create extension if not exists pgcrypto;

create table if not exists shops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  join_code text unique not null default upper(substr(md5(random()::text), 1, 6)),
  settings jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists members (
  shop_id uuid references shops on delete cascade,
  user_id uuid references auth.users on delete cascade,
  role text not null default 'cashier' check (role in ('owner','manager','cashier')),
  name text,
  primary key (shop_id, user_id)
);

create table if not exists records (
  shop_id uuid not null references shops on delete cascade,
  kind text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (shop_id, kind, id)
);
create index if not exists records_shop_kind on records (shop_id, kind);

create or replace function is_member(s uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where shop_id = s and user_id = auth.uid());
$$;
create or replace function is_manager(s uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where shop_id = s and user_id = auth.uid() and role in ('owner','manager'));
$$;

alter table shops enable row level security;
alter table members enable row level security;
alter table records enable row level security;

drop policy if exists shops_read on shops;
create policy shops_read on shops for select using (is_member(id));
drop policy if exists shops_write on shops;
create policy shops_write on shops for update using (is_manager(id));

drop policy if exists members_read on members;
create policy members_read on members for select using (is_member(shop_id));
drop policy if exists members_write on members;
create policy members_write on members for update using (is_manager(shop_id) and role <> 'owner') with check (role in ('manager','cashier'));
drop policy if exists members_delete on members;
create policy members_delete on members for delete using (is_manager(shop_id) and user_id <> auth.uid());

drop policy if exists records_all on records;
create policy records_all on records for all using (is_member(shop_id)) with check (is_member(shop_id));

-- A new account creates its own shop and becomes its owner.
create or replace function create_shop(shop_name text, owner_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare s uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  -- one café per installation: only the first account creates it, everyone else joins with the shop code
  if exists (select 1 from shops) then raise exception 'This café is already set up. Ask the owner for the shop code (Settings → Team).'; end if;
  insert into shops (name) values (shop_name) returning id into s;
  insert into members (shop_id, user_id, role, name) values (s, auth.uid(), 'owner', owner_name);
  return s;
end $$;

-- Staff join with the shop's join code (Settings → Team).
create or replace function join_shop(code text, member_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare s uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select id into s from shops where join_code = upper(trim(code));
  if s is null then raise exception 'Wrong shop code'; end if;
  insert into members (shop_id, user_id, role, name) values (s, auth.uid(), 'cashier', member_name)
  on conflict (shop_id, user_id) do nothing;
  return s;
end $$;

-- Customer Mini App: the public menu of one shop (no login).
create or replace function public_menu(s uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'shop', (select jsonb_build_object('name', name, 'settings', jsonb_build_object(
        'name_km', settings->'name_km', 'rate', settings->'rate', 'logo', settings->'logo',
        'welcome', settings->'welcome',
        'mini_open', coalesce(settings->'mini_open', 'true'::jsonb))) from shops where id = s),
    'categories', coalesce((select jsonb_agg(data) from records where shop_id = s and kind = 'categories'), '[]'),
    'items', coalesce((select jsonb_agg(data - 'cost' - 'recipe') from records where shop_id = s and kind = 'items' and coalesce((data->>'available')::boolean, true)), '[]'),
    'tables', coalesce((select jsonb_agg(jsonb_build_object('id', data->'id', 'name', data->'name')) from records where shop_id = s and kind = 'tables'), '[]')
  );
$$;

-- Customer Mini App: place an order. Prices are taken from the menu, never from the phone.
create or replace function place_order(s uuid, payload jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  line jsonb; it jsonb; q int; lines jsonb := '[]'; sub numeric := 0; oid text; num text;
begin
  if not exists (select 1 from shops where id = s and coalesce((settings->>'mini_open')::boolean, true)) then
    raise exception 'This shop is not taking online orders now';
  end if;
  -- protect the POS from a flood of fake orders
  if (select count(*) from records where shop_id = s and kind = 'orders' and data->>'source' = 'mini'
      and updated_at > now() - interval '10 minutes') >= 40 then
    raise exception 'Too many orders right now. Please order at the counter.';
  end if;
  for line in select * from jsonb_array_elements(coalesce(payload->'lines', '[]')) loop
    select data into it from records where shop_id = s and kind = 'items' and id = line->>'item_id'
      and coalesce((data->>'available')::boolean, true);
    q := greatest(1, least(50, coalesce((line->>'qty')::int, 1)));
    if it is not null then
      lines := lines || jsonb_build_object('item_id', it->>'id', 'name', it->>'name', 'name_km', it->>'name_km',
        'price', (it->>'price')::numeric, 'qty', q, 'note', left(coalesce(line->>'note', ''), 120));
      sub := sub + (it->>'price')::numeric * q;
    end if;
  end loop;
  if jsonb_array_length(lines) = 0 then raise exception 'Empty order'; end if;
  if jsonb_array_length(lines) > 40 then raise exception 'Too many lines'; end if;
  oid := gen_random_uuid()::text;
  num := 'M' || to_char(now() at time zone 'Asia/Phnom_Penh', 'HH24MISS');
  insert into records (shop_id, kind, id, data) values (s, 'orders', oid, jsonb_build_object(
    'id', oid, 'no', num, 'created_at', now(), 'status', 'new', 'source', 'mini',
    'type', case when payload->>'table_id' is not null then 'dine' else 'take' end,
    'table_id', payload->>'table_id', 'customer_name', left(coalesce(payload->>'customer_name', ''), 60),
    'customer_note', left(coalesce(payload->>'note', ''), 200),
    'lines', lines, 'subtotal', sub, 'discount_amt', 0, 'total', sub));
  return jsonb_build_object('id', oid, 'no', num, 'total', sub);
end $$;

-- Customer Mini App: follow the order's status.
create or replace function order_status(s uuid, oid text) returns text
language sql stable security definer set search_path = public as $$
  select data->>'status' from records where shop_id = s and kind = 'orders' and id = oid;
$$;

-- Wrong PINs are counted so nobody can try every PIN.
create table if not exists checkin_fails (shop_id uuid not null references shops on delete cascade, at timestamptz not null default now());
create index if not exists checkin_fails_shop_at on checkin_fails (shop_id, at);
alter table checkin_fails enable row level security; -- no policies: only the functions below use it

-- Staff check-in by QR: the staff member types their PIN; arriving or leaving is worked out.
create or replace function staff_checkin(s uuid, pin text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st jsonb; att record; d text; t timestamptz := now(); nid text;
begin
  if (select count(*) from checkin_fails where shop_id = s and at > now() - interval '15 minutes') >= 10 then
    raise exception 'Too many wrong PINs. Wait 15 minutes, or ask the manager to check you in.';
  end if;
  select data into st from records where shop_id = s and kind = 'staff' and data->>'pin' = pin
    and coalesce((data->>'active')::boolean, true) limit 1;
  if st is null then
    insert into checkin_fails (shop_id) values (s);
    delete from checkin_fails where at < now() - interval '1 day';
    return jsonb_build_object('error', 'Wrong PIN');
  end if;
  d := to_char(t at time zone 'Asia/Phnom_Penh', 'YYYY-MM-DD');
  select * into att from records where shop_id = s and kind = 'attendance'
    and data->>'staff_id' = st->>'id' and data->>'date' = d and data->>'out' is null limit 1;
  if att is null then
    nid := gen_random_uuid()::text;
    insert into records (shop_id, kind, id, data) values (s, 'attendance', nid,
      jsonb_build_object('id', nid, 'staff_id', st->>'id', 'staff_name', st->>'name', 'date', d, 'in', t));
    return jsonb_build_object('name', st->>'name', 'action', 'in', 'at', t);
  else
    update records set data = data || jsonb_build_object('out', t), updated_at = now()
      where shop_id = s and kind = 'attendance' and id = att.id;
    return jsonb_build_object('name', st->>'name', 'action', 'out', 'at', t);
  end if;
end $$;

-- The evening Telegram job (app/api/cron/daily) gets its data here with a password, so it needs no admin key.
-- Only a SHA-256 of CRON_SECRET (the value on Vercel) is stored. Set it once:
--   insert into private_config values ('cron_secret_sha256', encode(digest('<CRON_SECRET>', 'sha256'), 'hex'))
--   on conflict (key) do update set value = excluded.value;
create table if not exists private_config (key text primary key, value text not null);
alter table private_config enable row level security; -- no policies: nobody can read it through the API

create or replace function cron_report_data(secret text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare want text;
begin
  select value into want from private_config where key = 'cron_secret_sha256';
  if want is null or length(coalesce(secret, '')) < 24 or encode(extensions.digest(secret, 'sha256'), 'hex') is distinct from want then raise exception 'unauthorized'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', sh.id, 'name', sh.name, 'settings', jsonb_build_object('telegram', sh.settings->'telegram'),
      'orders', coalesce((select jsonb_agg(data) from records where shop_id = sh.id and kind = 'orders' and updated_at > now() - interval '3 days'), '[]'),
      'expenses', coalesce((select jsonb_agg(data) from records where shop_id = sh.id and kind = 'expenses' and data->>'date' >= to_char(now() - interval '3 days', 'YYYY-MM-DD')), '[]'),
      'ingredients', coalesce((select jsonb_agg(data) from records where shop_id = sh.id and kind = 'ingredients'), '[]')))
    from shops sh
    where coalesce((sh.settings->'telegram'->>'enabled')::boolean, false)
      and coalesce(sh.settings->'telegram'->>'token', '') <> '' and coalesce(sh.settings->'telegram'->>'chat_id', '') <> ''), '[]');
end $$;
revoke execute on function cron_report_data(text) from public;
grant execute on function cron_report_data(text) to anon;

-- functions are callable by everyone by default; allow only what each caller needs
revoke execute on function is_member(uuid), is_manager(uuid), create_shop(text, text), join_shop(text, text),
  public_menu(uuid), place_order(uuid, jsonb), order_status(uuid, text), staff_checkin(uuid, text) from public;
revoke execute on function is_member(uuid), is_manager(uuid), create_shop(text, text), join_shop(text, text) from anon;
grant execute on function is_member(uuid), is_manager(uuid) to authenticated;
grant execute on function public_menu(uuid), place_order(uuid, jsonb), order_status(uuid, text), staff_checkin(uuid, text) to anon, authenticated;
grant execute on function create_shop(text, text), join_shop(text, text) to authenticated;

-- New Mini App orders appear in the POS at once.
do $$ begin
  alter publication supabase_realtime add table records;
exception when others then null; end $$;

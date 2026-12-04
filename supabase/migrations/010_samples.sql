-- =====================================================================
-- Update 10: Samples books
--   * sample_books: the catalogue of sample titles (with cover photo)
--   * sample_moves: every delivery, return, new stock in and stock correction (with photo and signature)
--   * team members with the "samples" permission can save photos in the media folder
--   * live updates, so the whole team sees new records at once
-- Run once in Supabase → SQL Editor. Safe to run again.
-- =====================================================================

create table if not exists sample_books (
  id text primary key default gen_random_uuid()::text,
  code text,
  title text not null,
  subject text, grade text, publisher text,
  photo text,
  low_stock int,
  notes text,
  active boolean not null default true,
  created_at timestamptz default now()
);
create index if not exists sample_books_code on sample_books(code);

create table if not exists sample_moves (
  id text primary key default gen_random_uuid()::text,
  date date not null default current_date,
  kind text not null check (kind in ('in','delivered','returned','adjust')),
  book_id text not null references sample_books(id) on delete cascade,
  customer_id text references customers(id) on delete set null,
  qty int not null,
  photo text,
  signature text,
  received_by text,
  note text,
  by text, by_name text,
  import_id text,
  created_at timestamptz default now()
);
create index if not exists sample_moves_book on sample_moves(book_id);
create index if not exists sample_moves_customer on sample_moves(customer_id);
create index if not exists sample_moves_date on sample_moves(date);

alter table sample_books enable row level security;
alter table sample_moves enable row level security;

drop policy if exists sb_sel on sample_books;
create policy sb_sel on sample_books for select to authenticated using (crm_can('samples','view'));
drop policy if exists sb_ins on sample_books;
create policy sb_ins on sample_books for insert to authenticated with check (crm_can('samples','create'));
drop policy if exists sb_upd on sample_books;
create policy sb_upd on sample_books for update to authenticated using (crm_can('samples','edit') or crm_can('samples','create'));
drop policy if exists sb_del on sample_books;
create policy sb_del on sample_books for delete to authenticated using (crm_can('samples','delete'));

-- staff who only see their own customers still see every record without a customer (new stock in),
-- and the records of the customers they can see
drop policy if exists sm_sel on sample_moves;
create policy sm_sel on sample_moves for select to authenticated using (crm_can('samples','view') and (customer_id is null or crm_cust_ok(customer_id)));
drop policy if exists sm_ins on sample_moves;
create policy sm_ins on sample_moves for insert to authenticated with check (crm_can('samples','create'));
drop policy if exists sm_upd on sample_moves;
create policy sm_upd on sample_moves for update to authenticated using (crm_can('samples','edit') or (by = auth.uid()::text and crm_can('samples','create')));
drop policy if exists sm_del on sample_moves;
create policy sm_del on sample_moves for delete to authenticated using (crm_can('samples','delete'));

grant select, insert, update, delete on sample_books, sample_moves to authenticated;

-- import history for samples imports (undo)
drop policy if exists im_samples on imports;
create policy im_samples on imports for all to authenticated using (kind = 'samples' and crm_can('samples','view')) with check (kind = 'samples' and crm_can('samples','create'));

-- photos of books and deliveries go in the media folder under samples/
drop policy if exists media_samples_add on storage.objects;
create policy media_samples_add on storage.objects for insert to authenticated with check (bucket_id = 'media' and (storage.foldername(name))[1] = 'samples' and public.crm_can('samples', 'create'));

-- everyone already in the team gets the Samples page (admins always have it); change it in Settings → Users & Permissions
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
  foreach t in array array['sample_books','sample_moves'] loop
    begin execute format('alter publication supabase_realtime add table %I', t);
    exception when duplicate_object then null; when undefined_object then null; end;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- MMS follow-up migration for storage, saved views and Excel conflict imports.
-- Apply once after mms_phase1_schema.sql.

-- A conflict resolution may intentionally retain both versions of an order.
-- Keep the pair indexed for lookups and let the confirmed import workflow
-- detect duplicates before writing, rather than rejecting the chosen Add Both.
alter table public.execution_records
  drop constraint if exists execution_records_po_line_unique;
alter table public.execution_records
  add column if not exists duplicate_exception boolean not null default false;
create unique index if not exists execution_records_po_line_unique_active_idx
  on public.execution_records(po_number, po_line_item)
  where duplicate_exception = false;
create index if not exists execution_records_po_line_lookup_idx
  on public.execution_records(po_number, po_line_item);

create or replace function public.protect_execution_duplicate_exception()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.duplicate_exception and not (select public.current_user_is_admin()) then
    raise exception 'Only administrators can retain a conflicting duplicate';
  end if;
  return new;
end;
$$;
revoke all on function public.protect_execution_duplicate_exception() from public, anon, authenticated;
drop trigger if exists protect_execution_duplicate_exception on public.execution_records;
create trigger protect_execution_duplicate_exception
before insert or update of duplicate_exception on public.execution_records
for each row execute function public.protect_execution_duplicate_exception();

-- Profile visibility/role administration remains backed by auth.users. Email is
-- copied for the administrator's user list; it is not accepted from user input.
alter table public.profiles add column if not exists email text;
update public.profiles p set email = u.email
from auth.users u where u.id = p.id and p.email is distinct from u.email;
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)),
    new.email
  );
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

create or replace function public.protect_profile_role()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.role is distinct from old.role
    and not (select public.current_user_is_admin()) then
    raise exception 'Only administrators may change user roles';
  end if;
  return new;
end;
$$;
revoke all on function public.protect_profile_role() from public, anon, authenticated;
drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role before update of role on public.profiles
for each row execute function public.protect_profile_role();
grant select (id, display_name, email, role, created_at) on public.profiles to authenticated;
grant update (role) on public.profiles to authenticated;
drop policy if exists "Admins update user roles" on public.profiles;
create policy "Admins update user roles" on public.profiles
for update to authenticated using ((select public.current_user_is_admin()))
with check ((select public.current_user_is_admin()));

create table if not exists public.saved_views (
  saved_view_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null check (char_length(trim(name)) between 1 and 60),
  filters jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint saved_views_user_name_unique unique(user_id, name)
);
create index if not exists saved_views_user_id_idx on public.saved_views(user_id);
alter table public.saved_views enable row level security;
revoke all on public.saved_views from anon;
grant select, insert, update, delete on public.saved_views to authenticated;
drop policy if exists "Users read own saved views" on public.saved_views;
create policy "Users read own saved views" on public.saved_views
for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "Users create own saved views" on public.saved_views;
create policy "Users create own saved views" on public.saved_views
for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "Users update own saved views" on public.saved_views;
create policy "Users update own saved views" on public.saved_views
for update to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));
drop policy if exists "Users delete own saved views" on public.saved_views;
create policy "Users delete own saved views" on public.saved_views
for delete to authenticated using (user_id = (select auth.uid()));

-- Private drawing bucket: JPG/JPEG/PDF only, max 5 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mms-drawings', 'mms-drawings', false, 5242880, array['image/jpeg', 'application/pdf'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "MMS users read drawings" on storage.objects;
create policy "MMS users read drawings" on storage.objects
for select to authenticated using (bucket_id = 'mms-drawings');
drop policy if exists "MMS users upload drawings" on storage.objects;
create policy "MMS users upload drawings" on storage.objects
for insert to authenticated with check (bucket_id = 'mms-drawings');
drop policy if exists "MMS users update drawings" on storage.objects;
create policy "MMS users update drawings" on storage.objects
for update to authenticated using (bucket_id = 'mms-drawings')
with check (bucket_id = 'mms-drawings');
drop policy if exists "MMS admins delete drawing files" on storage.objects;
create policy "MMS admins delete drawing files" on storage.objects
for delete to authenticated using (
  bucket_id = 'mms-drawings'
  and (select public.current_user_is_admin())
);

-- Realtime membership for each user's saved-view data is intentionally omitted;
-- saved views are personal preferences and refresh on load/save.

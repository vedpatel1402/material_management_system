-- Run in the Supabase SQL Editor for a single-company workspace.
-- Create the first administrator in Supabase Auth, then set their profile role
-- to 'admin' using the Supabase SQL Editor (see README.md).
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'user' check (role in ('admin', 'user')),
  created_at timestamptz not null default now()
);

create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(trim(name)) between 1 and 60),
  color text not null default 'blue',
  subdepartments text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 100),
  department_id uuid references public.departments(id) on delete set null,
  subdepartment text,
  po_number text,
  status text not null default 'Planning' check (status in ('Planning', 'In progress', 'On hold', 'Completed')),
  due_date date,
  owner_name text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists projects_department_id_idx on public.projects(department_id);
create index if not exists projects_status_idx on public.projects(status);
create index if not exists projects_due_date_idx on public.projects(due_date) where due_date is not null;
create index if not exists projects_po_number_idx on public.projects(po_number) where po_number is not null;

create table if not exists public.workspace_settings (
  id integer primary key check (id = 1),
  annual_target integer not null default 24 check (annual_target > 0),
  updated_at timestamptz not null default now()
);
insert into public.workspace_settings (id, annual_target) values (1, 24) on conflict (id) do nothing;

create or replace function public.current_user_is_admin()
returns boolean
language sql stable security invoker
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  );
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists set_departments_updated_at on public.departments;
create trigger set_departments_updated_at before update on public.departments
for each row execute function public.set_updated_at();
drop trigger if exists set_projects_updated_at on public.projects;
create trigger set_projects_updated_at before update on public.projects
for each row execute function public.set_updated_at();
drop trigger if exists set_workspace_settings_updated_at on public.workspace_settings;
create trigger set_workspace_settings_updated_at before update on public.workspace_settings
for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)));
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.departments enable row level security;
alter table public.projects enable row level security;
alter table public.workspace_settings enable row level security;

revoke all on public.profiles, public.departments, public.projects, public.workspace_settings from anon;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.departments, public.projects to authenticated;
grant select, update on public.workspace_settings to authenticated;

drop policy if exists "Company users read profiles" on public.profiles;
create policy "Company users read profiles" on public.profiles for select to authenticated using (true);
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "Company users read departments" on public.departments;
create policy "Company users read departments" on public.departments for select to authenticated using (true);
drop policy if exists "Admins manage departments" on public.departments;
create policy "Admins manage departments" on public.departments for all to authenticated using ((select public.current_user_is_admin())) with check ((select public.current_user_is_admin()));

drop policy if exists "Company users read projects" on public.projects;
create policy "Company users read projects" on public.projects for select to authenticated using (true);
drop policy if exists "Company users create projects" on public.projects;
create policy "Company users create projects" on public.projects for insert to authenticated with check ((select auth.uid()) is not null);
drop policy if exists "Company users update projects" on public.projects;
create policy "Company users update projects" on public.projects for update to authenticated using ((select auth.uid()) is not null) with check ((select auth.uid()) is not null);
drop policy if exists "Admins delete projects" on public.projects;
create policy "Admins delete projects" on public.projects for delete to authenticated using ((select public.current_user_is_admin()));

drop policy if exists "Company users read workspace settings" on public.workspace_settings;
create policy "Company users read workspace settings" on public.workspace_settings for select to authenticated using (true);
drop policy if exists "Admins update workspace settings" on public.workspace_settings;
create policy "Admins update workspace settings" on public.workspace_settings for update to authenticated using ((select public.current_user_is_admin())) with check ((select public.current_user_is_admin()));

-- Add each realtime-enabled table to the publication once. Ignore duplicate membership on re-run.
do $$ begin alter publication supabase_realtime add table public.departments; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.projects; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.workspace_settings; exception when duplicate_object then null; end $$;

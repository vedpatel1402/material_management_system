-- MMS Phase 1: additive execution data model.
-- Apply after schema.sql in the Supabase SQL Editor. This preserves the
-- existing materialOS tables and data while introducing the MMS workflows.

create table if not exists public.execution_records (
  execution_id uuid primary key default gen_random_uuid(),
  serial_number text,
  sales_order_number text,
  wbs text,
  po_number text not null check (char_length(trim(po_number)) between 1 and 100),
  po_line_item text not null check (char_length(trim(po_line_item)) between 1 and 50),
  po_date date,
  item_code text,
  description text,
  size text,
  material text,
  standard text,
  order_quantity numeric(14, 3) not null default 0 check (order_quantity >= 0),
  type_of_work text not null check (type_of_work in ('Sub-Contracting', 'Services', 'Bought Out')),
  material_received boolean,
  basic_rate numeric(14, 2) not null default 0 check (basic_rate >= 0),
  total_rate numeric(14, 2) generated always as (round(basic_rate * 1.18, 2)) stored,
  inspection_call text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references auth.users(id) on delete set null,
  version integer not null default 1 check (version > 0),
  constraint execution_records_po_line_unique unique (po_number, po_line_item),
  constraint execution_records_material_received_rule check (
    (type_of_work = 'Sub-Contracting' and material_received is not null)
    or (type_of_work <> 'Sub-Contracting' and material_received is null)
  )
);

create index if not exists execution_records_po_number_idx on public.execution_records(po_number);
create index if not exists execution_records_wbs_idx on public.execution_records(wbs) where wbs is not null;
create index if not exists execution_records_sales_order_idx on public.execution_records(sales_order_number) where sales_order_number is not null;
create index if not exists execution_records_item_code_idx on public.execution_records(item_code) where item_code is not null;
create index if not exists execution_records_active_updated_idx on public.execution_records(updated_at desc) where deleted_at is null;

create table if not exists public.drawings (
  drawing_id uuid primary key default gen_random_uuid(),
  execution_id uuid not null references public.execution_records(execution_id),
  file_name text not null,
  file_path text not null unique,
  file_type text not null check (lower(file_type) in ('jpg', 'jpeg', 'pdf')),
  file_size bigint not null check (file_size between 1 and 5242880),
  uploaded_by uuid references auth.users(id) on delete set null default auth.uid(),
  uploaded_at timestamptz not null default now()
);
create index if not exists drawings_execution_id_idx on public.drawings(execution_id);

create table if not exists public.inspections (
  inspection_id uuid primary key default gen_random_uuid(),
  execution_id uuid not null references public.execution_records(execution_id),
  status text not null default 'Pending' check (status in ('Pending', 'Requested', 'Scheduled', 'Complete', 'Rejected')),
  inspection_date date,
  remarks text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists inspections_execution_id_idx on public.inspections(execution_id);
create index if not exists inspections_status_idx on public.inspections(status);

create table if not exists public.dispatches (
  dispatch_id uuid primary key default gen_random_uuid(),
  execution_id uuid not null references public.execution_records(execution_id),
  status text not null default 'Pending' check (status in ('Pending', 'Ready', 'Dispatched', 'Delivered')),
  lr_number text,
  dispatch_date date,
  remarks text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists dispatches_execution_id_idx on public.dispatches(execution_id);
create index if not exists dispatches_lr_number_idx on public.dispatches(lr_number) where lr_number is not null;
create index if not exists dispatches_status_idx on public.dispatches(status);

create table if not exists public.invoices (
  invoice_id uuid primary key default gen_random_uuid(),
  execution_id uuid not null references public.execution_records(execution_id),
  invoice_number text not null check (char_length(trim(invoice_number)) between 1 and 100),
  invoice_date date,
  remarks text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists invoices_execution_id_idx on public.invoices(execution_id);
create index if not exists invoices_invoice_number_idx on public.invoices(invoice_number);

create table if not exists public.monthly_load_plans (
  plan_id uuid primary key default gen_random_uuid(),
  execution_id uuid not null references public.execution_records(execution_id),
  month date not null check (extract(day from month) = 1),
  target_quantity numeric(14, 3) not null default 0 check (target_quantity >= 0),
  planned_quantity numeric(14, 3) not null default 0 check (planned_quantity >= 0),
  completed_quantity numeric(14, 3) not null default 0 check (completed_quantity >= 0),
  remaining_quantity numeric(14, 3) generated always as (planned_quantity - completed_quantity) stored,
  lr_number text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint monthly_load_plans_execution_month_unique unique (execution_id, month)
);
create index if not exists monthly_load_plans_month_idx on public.monthly_load_plans(month);
create index if not exists monthly_load_plans_lr_number_idx on public.monthly_load_plans(lr_number) where lr_number is not null;

-- A user may update operational fields, but core order/commercial identity
-- fields and the UUID cannot be changed after the execution record is created.
create or replace function public.protect_execution_record_core_fields()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.execution_id is distinct from old.execution_id then
    raise exception 'execution_id is immutable';
  end if;

  if not (select public.current_user_is_admin()) and (
    new.sales_order_number is distinct from old.sales_order_number
    or new.wbs is distinct from old.wbs
    or new.po_number is distinct from old.po_number
    or new.po_line_item is distinct from old.po_line_item
    or new.po_date is distinct from old.po_date
    or new.item_code is distinct from old.item_code
    or new.order_quantity is distinct from old.order_quantity
    or new.basic_rate is distinct from old.basic_rate
  ) then
    raise exception 'Only administrators may change core order and commercial fields';
  end if;

  if new.version <> old.version then
    raise exception 'version is managed by the database';
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.protect_execution_record_core_fields() from public, anon, authenticated;
drop trigger if exists protect_execution_record_core_fields on public.execution_records;
create trigger protect_execution_record_core_fields
before update on public.execution_records
for each row execute function public.protect_execution_record_core_fields();

create or replace function public.set_mms_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.set_mms_updated_at() from public, anon, authenticated;
drop trigger if exists set_inspections_updated_at on public.inspections;
create trigger set_inspections_updated_at before update on public.inspections
for each row execute function public.set_mms_updated_at();
drop trigger if exists set_dispatches_updated_at on public.dispatches;
create trigger set_dispatches_updated_at before update on public.dispatches
for each row execute function public.set_mms_updated_at();
drop trigger if exists set_invoices_updated_at on public.invoices;
create trigger set_invoices_updated_at before update on public.invoices
for each row execute function public.set_mms_updated_at();
drop trigger if exists set_monthly_load_plans_updated_at on public.monthly_load_plans;
create trigger set_monthly_load_plans_updated_at before update on public.monthly_load_plans
for each row execute function public.set_mms_updated_at();

alter table public.execution_records enable row level security;
alter table public.drawings enable row level security;
alter table public.inspections enable row level security;
alter table public.dispatches enable row level security;
alter table public.invoices enable row level security;
alter table public.monthly_load_plans enable row level security;

revoke all on public.execution_records, public.drawings, public.inspections,
  public.dispatches, public.invoices, public.monthly_load_plans from anon;
grant select, insert, update on public.execution_records to authenticated;
grant select, insert, update, delete on public.drawings, public.inspections,
  public.dispatches, public.invoices, public.monthly_load_plans to authenticated;

drop policy if exists "MMS users read active executions" on public.execution_records;
create policy "MMS users read active executions" on public.execution_records
for select to authenticated using (deleted_at is null or (select public.current_user_is_admin()));
drop policy if exists "MMS users create executions" on public.execution_records;
create policy "MMS users create executions" on public.execution_records
for insert to authenticated with check (
  (select auth.uid()) is not null
  and deleted_at is null
  and (created_by = (select auth.uid()) or created_by is null)
);
drop policy if exists "MMS users update active executions" on public.execution_records;
create policy "MMS users update active executions" on public.execution_records
for update to authenticated using (deleted_at is null or (select public.current_user_is_admin()))
with check (deleted_at is null or (select public.current_user_is_admin()));
-- Child workflows are writable by authenticated users while their parent is active;
-- only administrators can remove child records.
do $$
declare
  table_name text;
begin
  foreach table_name in array array['drawings', 'inspections', 'dispatches', 'invoices', 'monthly_load_plans'] loop
    execute format('drop policy if exists %I on public.%I', 'MMS users read active ' || table_name, table_name);
    execute format(
      'create policy %I on public.%I for select to authenticated using (exists (select 1 from public.execution_records e where e.execution_id = %I.execution_id and (e.deleted_at is null or (select public.current_user_is_admin()))))',
      'MMS users read active ' || table_name, table_name, table_name
    );
    execute format('drop policy if exists %I on public.%I', 'MMS users insert ' || table_name, table_name);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ((select auth.uid()) is not null and exists (select 1 from public.execution_records e where e.execution_id = %I.execution_id and e.deleted_at is null))',
      'MMS users insert ' || table_name, table_name, table_name
    );
    execute format('drop policy if exists %I on public.%I', 'MMS users update active ' || table_name, table_name);
    execute format(
      'create policy %I on public.%I for update to authenticated using (exists (select 1 from public.execution_records e where e.execution_id = %I.execution_id and e.deleted_at is null)) with check (exists (select 1 from public.execution_records e where e.execution_id = %I.execution_id and e.deleted_at is null))',
      'MMS users update active ' || table_name, table_name, table_name, table_name
    );
    execute format('drop policy if exists %I on public.%I', 'MMS admins delete ' || table_name, table_name);
    execute format('create policy %I on public.%I for delete to authenticated using ((select public.current_user_is_admin()))', 'MMS admins delete ' || table_name, table_name);
  end loop;
end;
$$;

-- Keep the Realtime payloads in sync with saved MMS data.
do $$
declare
  table_name text;
begin
  foreach table_name in array array['execution_records', 'drawings', 'inspections', 'dispatches', 'invoices', 'monthly_load_plans'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    exception when duplicate_object then
      null;
    end;
  end loop;
end;
$$;

-- MMS Phase 3: close data-dictionary, administration, and audit gaps.
-- Apply after schema.sql, mms_phase1_schema.sql, and mms_phase2_workflows.sql.
-- Additive and re-runnable; it does not rewrite existing business data.

alter table public.execution_records
  add column if not exists serial_no integer,
  add column if not exists gst_rate numeric(5,2) not null default 18.00,
  add column if not exists dispatch_status text,
  add column if not exists invoice_number text,
  add column if not exists material_received_at date;

-- Convert the legacy 18% generated value into a database-maintained value
-- that can use the row's GST rate while keeping existing totals intact.
do $$
begin
  if exists (
    select 1 from pg_attribute
    where attrelid='public.execution_records'::regclass
      and attname='total_rate' and attgenerated <> '' and not attisdropped
  ) then
    alter table public.execution_records alter column total_rate drop expression;
  end if;
end;
$$;
create sequence if not exists public.execution_serial_no_seq;
update public.execution_records
set serial_no = nextval('public.execution_serial_no_seq')
where serial_no is null;
select setval('public.execution_serial_no_seq',
  (select coalesce(max(serial_no),0)+1 from public.execution_records), false);
alter table public.execution_records
  alter column serial_no set default nextval('public.execution_serial_no_seq'),
  alter column serial_no set not null;
create unique index if not exists execution_records_serial_no_unique_idx
  on public.execution_records(serial_no);

create or replace function public.protect_execution_record_core_fields()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.execution_id is distinct from old.execution_id then
    raise exception 'execution_id is immutable';
  end if;
  if new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
    raise exception 'Creation metadata is immutable';
  end if;
  if not (select public.current_user_is_admin()) and (
    new.deleted_at is distinct from old.deleted_at or new.deleted_by is distinct from old.deleted_by
  ) then raise exception 'Only administrators may delete or restore execution records'; end if;
  if not (select public.current_user_is_admin()) and (
    new.serial_no is distinct from old.serial_no
    or new.serial_number is distinct from old.serial_number
    or new.sales_order_number is distinct from old.sales_order_number
    or new.wbs is distinct from old.wbs
    or new.po_number is distinct from old.po_number
    or new.po_line_item is distinct from old.po_line_item
    or new.po_date is distinct from old.po_date
    or new.item_code is distinct from old.item_code
    or new.order_quantity is distinct from old.order_quantity
    or new.basic_rate is distinct from old.basic_rate
    or new.gst_rate is distinct from old.gst_rate
  ) then
    raise exception 'Only administrators may change core order and commercial fields';
  end if;
  if new.version <> old.version then raise exception 'version is managed by the database'; end if;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.protect_execution_record_core_fields() from public, anon, authenticated;

alter table public.drawings
  add column if not exists drawing_number text,
  add column if not exists drawing_revision text not null default 'A',
  add column if not exists drawing_title text,
  add column if not exists drawing_type text,
  add column if not exists status text not null default 'Pending',
  add column if not exists approved_by uuid references auth.users(id) on delete set null,
  add column if not exists approved_at timestamptz,
  add column if not exists remarks text,
  add column if not exists supersedes_drawing_id uuid references public.drawings(drawing_id) on delete set null,
  add column if not exists deleted_at timestamptz;

create or replace function public.protect_drawing_approval()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare is_admin boolean;
begin
  is_admin := (select public.current_user_is_admin())
    or current_user in ('postgres','service_role','supabase_admin');
  if tg_op='INSERT' then
    if new.status in ('Approved','Obsolete') and not is_admin then
      raise exception 'Only administrators may approve drawings or create obsolete records';
    end if;
    if new.status='Approved' then
      new.approved_by := (select auth.uid());
      new.approved_at := now();
    end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    if new.status='Approved' and not is_admin then
      raise exception 'Only administrators may approve drawings';
    end if;
    if new.status='Obsolete' and not is_admin and not exists (
      select 1 from public.drawings d
      where d.supersedes_drawing_id=old.drawing_id and d.status<>'Obsolete'
    ) then
      raise exception 'A drawing can be marked obsolete only after a replacement revision is saved';
    end if;
    if new.status='Approved' then
      new.approved_by := (select auth.uid());
      new.approved_at := now();
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.protect_drawing_approval() from public, anon, authenticated;
drop trigger if exists protect_drawing_approval on public.drawings;
create trigger protect_drawing_approval before insert or update of status on public.drawings
for each row execute function public.protect_drawing_approval();

create or replace function public.validate_drawing_storage_reference()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op='UPDATE' and (
    new.drawing_id is distinct from old.drawing_id
    or new.execution_id is distinct from old.execution_id
    or new.file_name is distinct from old.file_name
    or new.file_path is distinct from old.file_path
    or new.file_type is distinct from old.file_type
    or new.file_size is distinct from old.file_size
    or new.uploaded_by is distinct from old.uploaded_by
  ) then
    raise exception 'Drawing identity and file metadata are immutable';
  end if;
  if new.file_path not like new.execution_id::text || '/%'
     or not exists (
       select 1 from storage.objects o
       where o.bucket_id='mms-drawings' and o.name=new.file_path
     ) then
    raise exception 'Drawing metadata must reference an uploaded file in its execution folder';
  end if;
  return new;
end;
$$;
revoke all on function public.validate_drawing_storage_reference() from public, anon, authenticated;
drop trigger if exists validate_drawing_storage_reference on public.drawings;
create trigger validate_drawing_storage_reference before insert or update on public.drawings
for each row execute function public.validate_drawing_storage_reference();

create or replace function public.save_drawing_revision(p_record jsonb)
returns public.drawings
language plpgsql security definer set search_path = '' as $$
declare
  created public.drawings;
  prior public.drawings;
  parent public.execution_records;
  parent_id uuid := (p_record->>'execution_id')::uuid;
  prior_id uuid := (p_record->>'supersedes_drawing_id')::uuid;
  requested_status text := coalesce(p_record->>'status','Pending');
begin
  if (select auth.uid()) is null or not (select public.current_user_is_active()) then
    raise exception 'Active account required';
  end if;
  select * into parent from public.execution_records e
  where e.execution_id=parent_id and e.deleted_at is null for update;
  if not found then
    raise exception 'An active execution record is required';
  end if;
  if nullif(trim(p_record->>'drawing_number'),'') is null
     or nullif(trim(p_record->>'drawing_revision'),'') is null
     or nullif(trim(p_record->>'file_name'),'') is null then
    raise exception 'Drawing number, revision, and file name are required';
  end if;
  if coalesce(p_record->>'file_path','') not like parent_id::text || '/%' then
    raise exception 'Drawing files must be stored in their execution record folder';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id='mms-drawings' and o.name=p_record->>'file_path') then
    raise exception 'Upload the drawing file before saving its revision';
  end if;
  if requested_status not in ('Pending','In Review','Approved') then
    raise exception 'A new drawing revision must be Pending, In Review, or Approved';
  end if;
  if requested_status='Approved' and not (select public.current_user_is_admin()) then
    raise exception 'Only administrators may approve drawings';
  end if;
  select * into prior from public.drawings d
  where d.drawing_id=prior_id and d.execution_id=parent_id for update;
  if not found then raise exception 'The drawing being revised was not found for this execution'; end if;
  if prior.deleted_at is not null or prior.status='Obsolete' then
    raise exception 'Choose the active drawing revision to create its replacement';
  end if;
  if lower(trim(prior.drawing_revision))=lower(trim(coalesce(p_record->>'drawing_revision',''))) then
    raise exception 'A revision must use a different revision value';
  end if;

  insert into public.drawings (
    drawing_id,execution_id,drawing_number,drawing_revision,drawing_title,drawing_type,status,
    remarks,supersedes_drawing_id,file_name,file_path,file_type,file_size,uploaded_by
  ) values (
    coalesce(nullif(p_record->>'drawing_id','')::uuid,gen_random_uuid()),parent_id,
    nullif(trim(p_record->>'drawing_number'),''),trim(p_record->>'drawing_revision'),
    nullif(trim(p_record->>'drawing_title'),''),nullif(trim(p_record->>'drawing_type'),''),
    requested_status,nullif(trim(p_record->>'remarks'),''),prior_id,
    p_record->>'file_name',p_record->>'file_path',lower(p_record->>'file_type'),
    (p_record->>'file_size')::bigint,(select auth.uid())
  ) returning * into created;

  update public.drawings set status='Obsolete' where drawing_id=prior_id;
  return created;
end;
$$;
revoke all on function public.save_drawing_revision(jsonb) from public, anon;
grant execute on function public.save_drawing_revision(jsonb) to authenticated;

alter table public.inspections
  add column if not exists inspection_number text,
  add column if not exists inspection_type text,
  add column if not exists inspector_id uuid references auth.users(id) on delete set null,
  add column if not exists result text,
  add column if not exists quantity_inspected numeric(14,3),
  add column if not exists quantity_passed numeric(14,3),
  add column if not exists quantity_failed numeric(14,3),
  add column if not exists attachment_path text,
  add column if not exists deleted_at timestamptz;

alter table public.dispatches
  add column if not exists quantity numeric(14,3),
  add column if not exists quantity_override_reason text,
  add column if not exists customer text,
  add column if not exists delivery_address text,
  add column if not exists transport_name text,
  add column if not exists vehicle_number text,
  add column if not exists driver_name text,
  add column if not exists cancelled_at timestamptz,
  add column if not exists deleted_at timestamptz;
alter table public.dispatches
  drop constraint if exists dispatches_status_check,
  add constraint dispatches_status_check check (status in ('Pending','Ready','Dispatched','Delivered','Cancelled')),
  drop constraint if exists dispatches_quantity_check,
  add constraint dispatches_quantity_check check (quantity is null or quantity > 0);

alter table public.invoices
  add column if not exists invoice_amount numeric(14,2),
  add column if not exists payment_status text not null default 'Unpaid',
  add column if not exists due_date date,
  add column if not exists paid_at date,
  add column if not exists deleted_at timestamptz;

alter table public.monthly_load_plans
  add column if not exists deleted_at timestamptz;
alter table public.monthly_load_plans
  drop constraint if exists monthly_load_plans_completed_not_over_planned_check,
  add constraint monthly_load_plans_completed_not_over_planned_check
    check (completed_quantity <= planned_quantity);

alter table public.profiles
  add column if not exists email text,
  add column if not exists is_active boolean not null default true,
  add column if not exists department text;
grant select (id,display_name,email,role,created_at,is_active,department) on public.profiles to authenticated;
update public.profiles p
set email = u.email
from auth.users u
where p.id = u.id and p.email is distinct from u.email;

alter table public.execution_records
  drop constraint if exists execution_records_gst_rate_check,
  add constraint execution_records_gst_rate_check check (gst_rate >= 0 and gst_rate <= 100);
alter table public.drawings
  drop constraint if exists drawings_status_check,
  add constraint drawings_status_check check (status in ('Pending','In Review','Approved','Obsolete'));
alter table public.inspections
  drop constraint if exists inspections_quantity_check,
  add constraint inspections_quantity_check check (
    coalesce(quantity_inspected,0) >= 0 and coalesce(quantity_passed,0) >= 0
    and coalesce(quantity_failed,0) >= 0
    and (quantity_passed is null or quantity_inspected is null or quantity_passed <= quantity_inspected)
    and (quantity_failed is null or quantity_inspected is null or quantity_failed <= quantity_inspected)
    and (quantity_inspected is null or coalesce(quantity_passed,0)+coalesce(quantity_failed,0) <= quantity_inspected)
  );
alter table public.invoices
  drop constraint if exists invoices_payment_status_check,
  add constraint invoices_payment_status_check check (payment_status in ('Unpaid','Partially Paid','Paid','Overdue'));

create index if not exists drawings_number_idx on public.drawings(drawing_number) where drawing_number is not null;
create index if not exists inspections_number_idx on public.inspections(inspection_number) where inspection_number is not null;
create index if not exists dispatches_number_idx on public.dispatches(lr_number) where lr_number is not null;
create index if not exists invoices_active_number_idx on public.invoices(invoice_number) where deleted_at is null;
create index if not exists execution_records_serial_no_idx on public.execution_records(serial_no) where serial_no is not null;
do $$
begin
  if exists (
    select 1 from public.execution_records
    where not duplicate_exception
    group by lower(trim(po_number)),lower(trim(po_line_item)) having count(*)>1
  ) then
    raise exception 'Resolve case-insensitive PO and line conflicts before applying Phase 3';
  end if;
end;
$$;
drop index if exists public.execution_records_po_line_unique_active_idx;
create unique index if not exists execution_records_po_line_unique_active_ci_idx
  on public.execution_records(lower(trim(po_number)),lower(trim(po_line_item)))
  where duplicate_exception=false;
create index if not exists execution_records_po_line_lookup_ci_idx
  on public.execution_records(lower(trim(po_number)),lower(trim(po_line_item)));

create table if not exists public.roles_permissions (
  role_name text primary key check (role_name in ('admin','user')),
  can_import boolean not null,
  can_export boolean not null,
  can_delete boolean not null,
  can_manage_users boolean not null,
  can_manage_tables boolean not null,
  can_edit_protected_fields boolean not null,
  updated_at timestamptz not null default now()
);
insert into public.roles_permissions
  (role_name,can_import,can_export,can_delete,can_manage_users,can_manage_tables,can_edit_protected_fields)
values
  ('admin',true,true,true,true,true,true),
  ('user',false,true,false,false,false,false)
on conflict (role_name) do update set
  can_import=excluded.can_import, can_export=excluded.can_export,
  can_delete=excluded.can_delete, can_manage_users=excluded.can_manage_users,
  can_manage_tables=excluded.can_manage_tables,
  can_edit_protected_fields=excluded.can_edit_protected_fields,
  updated_at=now();
alter table public.roles_permissions enable row level security;
revoke all on public.roles_permissions from anon, authenticated;
grant select on public.roles_permissions to authenticated;
drop policy if exists "Authenticated users read role permissions" on public.roles_permissions;
create policy "Authenticated users read role permissions" on public.roles_permissions
for select to authenticated using ((select auth.uid()) is not null);

create table if not exists public.audit_logs (
  audit_id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('INSERT','UPDATE','DELETE','RESTORE','IMPORT','EXPORT','LOGIN','ROLE_CHANGE')),
  table_name text not null,
  record_id text,
  old_values jsonb,
  new_values jsonb,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.audit_logs add column if not exists details jsonb not null default '{}'::jsonb;
create index if not exists audit_logs_created_at_idx on public.audit_logs(created_at desc);
create index if not exists audit_logs_actor_id_idx on public.audit_logs(actor_id, created_at desc);
create index if not exists audit_logs_entity_idx on public.audit_logs(table_name, record_id, created_at desc);
alter table public.audit_logs enable row level security;
revoke all on public.audit_logs from anon, authenticated;
grant select on public.audit_logs to authenticated;
drop policy if exists "Admins read audit logs" on public.audit_logs;
create policy "Admins read audit logs" on public.audit_logs
for select to authenticated using ((select public.current_user_is_admin()));

create or replace function public.current_user_is_active()
returns boolean
language sql stable security invoker
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
  );
$$;
revoke all on function public.current_user_is_active() from public, anon;
grant execute on function public.current_user_is_active() to authenticated;

create or replace function public.current_user_is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id=(select auth.uid()) and p.role='admin' and p.is_active
  );
$$;
revoke all on function public.current_user_is_admin() from public, anon;
grant execute on function public.current_user_is_admin() to authenticated;

drop policy if exists "Authenticated users read role permissions" on public.roles_permissions;
create policy "Authenticated users read role permissions" on public.roles_permissions
for select to authenticated using ((select public.current_user_is_active()));

-- Apply account activation to the retained materialOS dashboard tables too.
drop policy if exists "Company users read departments" on public.departments;
create policy "Company users read departments" on public.departments
for select to authenticated using ((select public.current_user_is_active()));
drop policy if exists "Company users read projects" on public.projects;
create policy "Company users read projects" on public.projects
for select to authenticated using ((select public.current_user_is_active()));
drop policy if exists "Company users create projects" on public.projects;
create policy "Company users create projects" on public.projects
for insert to authenticated with check ((select public.current_user_is_active()));
drop policy if exists "Company users update projects" on public.projects;
create policy "Company users update projects" on public.projects
for update to authenticated using ((select public.current_user_is_active()))
with check ((select public.current_user_is_active()));
drop policy if exists "Company users read workspace settings" on public.workspace_settings;
create policy "Company users read workspace settings" on public.workspace_settings
for select to authenticated using ((select public.current_user_is_active()));
drop policy if exists "Admins update workspace settings" on public.workspace_settings;
create policy "Admins update workspace settings" on public.workspace_settings
for update to authenticated using ((select public.current_user_is_admin()))
with check ((select public.current_user_is_admin()));

create or replace function public.log_mms_login()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not (select public.current_user_is_active()) then
    raise exception 'Active account required';
  end if;
  insert into public.audit_logs(actor_id,action,table_name,record_id,details)
  values ((select auth.uid()),'LOGIN','auth','',jsonb_build_object('event','SIGNED_IN'));
end;
$$;
revoke all on function public.log_mms_login() from public, anon;
grant execute on function public.log_mms_login() to authenticated;

create or replace function public.log_mms_export(p_table text,p_row_count integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not (select public.current_user_is_active()) then
    raise exception 'Active account required';
  end if;
  if p_table not in ('executions','drawings','inspections','dispatches','invoices','plans')
      or p_row_count is null or p_row_count < 0 or p_row_count > 1000000 then
    raise exception 'Export scope or row count is invalid';
  end if;
  insert into public.audit_logs(actor_id,action,table_name,details)
  values ((select auth.uid()),'EXPORT',p_table,jsonb_build_object('row_count',p_row_count,'scope','current_view'));
end;
$$;
revoke all on function public.log_mms_export(text,integer) from public, anon;
grant execute on function public.log_mms_export(text,integer) to authenticated;

-- Manual record creation stays available to active users. Batch import has a
-- separate administrator-only RPC so bulk writes cannot bypass the role gate.
create or replace function public.create_execution_record(p_record jsonb)
returns public.execution_records
language plpgsql security definer set search_path = '' as $$
declare created public.execution_records;
begin
  if (select auth.uid()) is null or not (select public.current_user_is_active()) then raise exception 'Active account required'; end if;
  if nullif(trim(p_record->>'sales_order_number'),'') is null
     or nullif(trim(p_record->>'wbs'),'') is null
     or nullif(trim(p_record->>'po_number'),'') is null
     or nullif(trim(p_record->>'po_line_item'),'') is null
     or nullif(p_record->>'po_date','') is null
     or nullif(trim(p_record->>'item_code'),'') is null then
    raise exception 'Sales order, WBS, PO number, line item, PO date, and item code are required';
  end if;
  insert into public.execution_records (
    sales_order_number,wbs,po_number,po_line_item,po_date,item_code,description,size,material,standard,
    order_quantity,type_of_work,material_received,basic_rate,gst_rate,inspection_call,serial_number,created_by
  ) values (
    p_record->>'sales_order_number',p_record->>'wbs',p_record->>'po_number',p_record->>'po_line_item',
    nullif(p_record->>'po_date','')::date,p_record->>'item_code',p_record->>'description',p_record->>'size',
    p_record->>'material',p_record->>'standard',nullif(p_record->>'order_quantity','')::numeric,
    p_record->>'type_of_work',nullif(p_record->>'material_received','')::boolean,
    nullif(p_record->>'basic_rate','')::numeric,coalesce(nullif(p_record->>'gst_rate','')::numeric,18),
    nullif(p_record->>'inspection_call','')::date,p_record->>'serial_number',(select auth.uid())
  ) returning * into created;
  return created;
end;
$$;
drop function if exists public.import_mms_execution_records(jsonb);
revoke all on function public.create_execution_record(jsonb) from public, anon;
grant execute on function public.create_execution_record(jsonb) to authenticated;
revoke insert on public.execution_records from authenticated;

-- Execute each workbook import as one database transaction: all parent rows,
-- conflict updates, and supported linked rows commit together or roll back.
create or replace function public.import_mms_batch(p_operations jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  operation jsonb;
  row_data jsonb;
  linked jsonb;
  operation_mode text;
  saved public.execution_records;
  results jsonb := '[]'::jsonb;
  saved_id uuid;
begin
  if (select auth.uid()) is null or not (select public.current_user_is_active())
      or not (select public.current_user_is_admin()) then
    raise exception 'Only active administrators may import execution records';
  end if;
  if p_operations is null or jsonb_typeof(p_operations) <> 'array'
      or jsonb_array_length(p_operations) > 1000 then
    raise exception 'Import must be an array of at most 1000 operations';
  end if;

  for operation in select value from jsonb_array_elements(p_operations)
  loop
    operation_mode := operation->>'mode';
    row_data := operation->'record';
    linked := coalesce(operation->'linked','{}'::jsonb);
    if jsonb_typeof(operation) <> 'object' or operation_mode is null
       or operation_mode not in ('insert','update') or jsonb_typeof(row_data) <> 'object'
       or jsonb_typeof(linked) <> 'object' then
      raise exception 'Each import operation must contain an insert/update mode and a record';
    end if;
    if nullif(trim(row_data->>'sales_order_number'),'') is null
       or nullif(trim(row_data->>'wbs'),'') is null
       or nullif(trim(row_data->>'po_number'),'') is null
       or nullif(trim(row_data->>'po_line_item'),'') is null
       or nullif(row_data->>'po_date','') is null
       or nullif(trim(row_data->>'item_code'),'') is null
       or nullif(row_data->>'order_quantity','') is null
       or nullif(row_data->>'basic_rate','') is null
       or nullif(trim(row_data->>'type_of_work'),'') is null then
      raise exception 'Every import row must contain all required execution fields';
    end if;

    if operation_mode='insert' then
      insert into public.execution_records (
        execution_id,sales_order_number,wbs,po_number,po_line_item,po_date,item_code,
        description,size,material,standard,order_quantity,type_of_work,material_received,
        basic_rate,gst_rate,inspection_call,serial_number,duplicate_exception,created_by
      ) values (
        coalesce(nullif(row_data->>'execution_id','')::uuid,gen_random_uuid()),
        row_data->>'sales_order_number',row_data->>'wbs',row_data->>'po_number',row_data->>'po_line_item',
        nullif(row_data->>'po_date','')::date,row_data->>'item_code',row_data->>'description',
        row_data->>'size',row_data->>'material',row_data->>'standard',
        nullif(row_data->>'order_quantity','')::numeric,row_data->>'type_of_work',
        nullif(row_data->>'material_received','')::boolean,nullif(row_data->>'basic_rate','')::numeric,
        coalesce(nullif(row_data->>'gst_rate','')::numeric,18),
        nullif(row_data->>'inspection_call','')::date,row_data->>'serial_number',
        coalesce(nullif(row_data->>'duplicate_exception','')::boolean,false),(select auth.uid())
      ) returning * into saved;
    else
      update public.execution_records set
        sales_order_number=row_data->>'sales_order_number',wbs=row_data->>'wbs',
        po_number=row_data->>'po_number',po_line_item=row_data->>'po_line_item',
        po_date=nullif(row_data->>'po_date','')::date,item_code=row_data->>'item_code',
        description=row_data->>'description',size=row_data->>'size',material=row_data->>'material',
        standard=row_data->>'standard',order_quantity=nullif(row_data->>'order_quantity','')::numeric,
        type_of_work=row_data->>'type_of_work',material_received=nullif(row_data->>'material_received','')::boolean,
        basic_rate=nullif(row_data->>'basic_rate','')::numeric,
        gst_rate=coalesce(nullif(row_data->>'gst_rate','')::numeric,18),
        inspection_call=nullif(row_data->>'inspection_call','')::date,
        serial_number=row_data->>'serial_number'
      where execution_id=(row_data->>'execution_id')::uuid
        and version=(row_data->>'version')::integer and deleted_at is null
      returning * into saved;
      if not found then raise exception 'Import conflict is stale; refresh the records and review again'; end if;
    end if;

    saved_id := saved.execution_id;
    results := results || jsonb_build_array(to_jsonb(saved));

    if linked ? 'inspection' then
      insert into public.inspections(execution_id,status,inspection_date,remarks,inspection_number,inspection_type,result,quantity_inspected,quantity_passed,quantity_failed)
      values (saved_id,coalesce(linked->'inspection'->>'status','Pending'),
        nullif(linked->'inspection'->>'inspection_date','')::date,
        linked->'inspection'->>'remarks',linked->'inspection'->>'inspection_number',
        linked->'inspection'->>'inspection_type',linked->'inspection'->>'result',
        nullif(linked->'inspection'->>'quantity_inspected','')::numeric,
        nullif(linked->'inspection'->>'quantity_passed','')::numeric,
        nullif(linked->'inspection'->>'quantity_failed','')::numeric);
    end if;
    if linked ? 'dispatch' then
      insert into public.dispatches(execution_id,status,lr_number,dispatch_date,remarks,quantity,quantity_override_reason,customer,delivery_address,transport_name,vehicle_number,driver_name)
      values (saved_id,coalesce(linked->'dispatch'->>'status','Pending'),
        linked->'dispatch'->>'lr_number',nullif(linked->'dispatch'->>'dispatch_date','')::date,
        linked->'dispatch'->>'remarks',nullif(linked->'dispatch'->>'quantity','')::numeric,
        linked->'dispatch'->>'quantity_override_reason',linked->'dispatch'->>'customer',
        linked->'dispatch'->>'delivery_address',linked->'dispatch'->>'transport_name',
        linked->'dispatch'->>'vehicle_number',linked->'dispatch'->>'driver_name');
    end if;
    if linked ? 'invoice' then
      insert into public.invoices(execution_id,invoice_number,invoice_date,remarks,invoice_amount,payment_status,due_date,paid_at)
      values (saved_id,linked->'invoice'->>'invoice_number',
        nullif(linked->'invoice'->>'invoice_date','')::date,linked->'invoice'->>'remarks',
        nullif(linked->'invoice'->>'invoice_amount','')::numeric,
        coalesce(linked->'invoice'->>'payment_status','Unpaid'),
        nullif(linked->'invoice'->>'due_date','')::date,nullif(linked->'invoice'->>'paid_at','')::date);
    end if;
    if linked ? 'plan' then
      insert into public.monthly_load_plans(execution_id,month,target_quantity,planned_quantity,completed_quantity,lr_number)
      values (saved_id,date_trunc('month',(linked->'plan'->>'month')::date)::date,
        coalesce(nullif(linked->'plan'->>'target_quantity','')::numeric,0),
        coalesce(nullif(linked->'plan'->>'planned_quantity','')::numeric,0),
        coalesce(nullif(linked->'plan'->>'completed_quantity','')::numeric,0),
        linked->'plan'->>'lr_number');
    end if;
  end loop;
  insert into public.audit_logs(actor_id,action,table_name,details)
  values ((select auth.uid()),'IMPORT','execution_records',
    jsonb_build_object('operation_count',jsonb_array_length(p_operations)));
  return results;
end;
$$;
revoke all on function public.import_mms_batch(jsonb) from public, anon;
grant execute on function public.import_mms_batch(jsonb) to authenticated;

create or replace function public.validate_dispatch_quantity()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  order_qty numeric;
  plan_qty numeric;
  dispatched_qty numeric;
  dispatch_limit numeric;
begin
  if new.status='Cancelled' or new.quantity is null then return new; end if;
  select e.order_quantity into order_qty
  from public.execution_records e
  where e.execution_id=new.execution_id and e.deleted_at is null
  for update;
  if order_qty is null then raise exception 'Dispatch requires an active execution record'; end if;
  select coalesce(sum(p.completed_quantity),0) into plan_qty
  from public.monthly_load_plans p where p.execution_id=new.execution_id and p.deleted_at is null;
  select coalesce(sum(d.quantity),0) into dispatched_qty
  from public.dispatches d
  where d.execution_id=new.execution_id and d.status<>'Cancelled'
    and d.dispatch_id is distinct from new.dispatch_id;
  if plan_qty > 0 then
    dispatch_limit := plan_qty;
  else
    dispatch_limit := order_qty;
  end if;
  if dispatched_qty + new.quantity > dispatch_limit
     and not ((select public.current_user_is_admin()) and nullif(trim(new.quantity_override_reason),'') is not null) then
    raise exception 'Dispatch quantity exceeds completed production/order quantity; an administrator must provide an override reason';
  end if;
  return new;
end;
$$;
revoke all on function public.validate_dispatch_quantity() from public, anon, authenticated;
drop trigger if exists validate_dispatch_quantity on public.dispatches;
create trigger validate_dispatch_quantity before insert or update of execution_id,quantity,status,quantity_override_reason
on public.dispatches for each row execute function public.validate_dispatch_quantity();

create or replace function public.write_mms_audit_log()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  old_row jsonb;
  new_row jsonb;
  row_id text;
  action_name text;
begin
  if tg_op <> 'INSERT' then old_row := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then new_row := to_jsonb(new); end if;
  row_id := coalesce(new_row->>'execution_id',new_row->>'drawing_id',new_row->>'inspection_id',
    new_row->>'dispatch_id',new_row->>'invoice_id',new_row->>'plan_id',new_row->>'id',
    old_row->>'execution_id',old_row->>'drawing_id',old_row->>'inspection_id',
    old_row->>'dispatch_id',old_row->>'invoice_id',old_row->>'plan_id',old_row->>'id');
  action_name := case
    when tg_op='UPDATE' and old_row ? 'deleted_at' and old_row->>'deleted_at' is null
      and new_row->>'deleted_at' is not null then 'DELETE'
    when tg_op='UPDATE' and old_row ? 'deleted_at' and old_row->>'deleted_at' is not null
      and new_row->>'deleted_at' is null then 'RESTORE'
    when tg_op='UPDATE' and tg_table_name='profiles' and old_row->>'role' is distinct from new_row->>'role' then 'ROLE_CHANGE'
    else tg_op
  end;
  insert into public.audit_logs(actor_id,action,table_name,record_id,old_values,new_values,details)
  values ((select auth.uid()),action_name,tg_table_name,row_id,old_row,new_row,
    jsonb_build_object('operation',tg_op,'trigger','write_mms_audit_log'));
  return null;
end;
$$;
revoke all on function public.write_mms_audit_log() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['execution_records','drawings','inspections','dispatches','invoices','monthly_load_plans','profiles','departments','projects','workspace_settings'] loop
    execute format('drop trigger if exists mms_audit_log on public.%I',t);
    execute format('create trigger mms_audit_log after insert or update or delete on public.%I for each row execute function public.write_mms_audit_log()',t);
  end loop;
end;
$$;

-- Drawing revision writes run through save_drawing_revision; direct updates are
-- reserved for administrators approving or correcting drawing records.
drop policy if exists "MMS users update active drawings" on public.drawings;
drop policy if exists "MMS admins update drawings" on public.drawings;
create policy "MMS admins update drawings" on public.drawings
for update to authenticated
using ((select public.current_user_is_admin()) and exists (
  select 1 from public.execution_records e
  where e.execution_id=drawings.execution_id and e.deleted_at is null
))
with check ((select public.current_user_is_admin()) and exists (
  select 1 from public.execution_records e
  where e.execution_id=drawings.execution_id and e.deleted_at is null
));

-- RLS remains the source of truth; UI role checks are only a convenience.
drop policy if exists "MMS users read active executions" on public.execution_records;
create policy "MMS users read active executions" on public.execution_records
for select to authenticated using ((select public.current_user_is_active()) and (deleted_at is null or (select public.current_user_is_admin())));
drop policy if exists "MMS users create executions" on public.execution_records;
create policy "MMS users create executions" on public.execution_records
for insert to authenticated with check ((select public.current_user_is_active()) and deleted_at is null and (created_by=(select auth.uid()) or created_by is null));
drop policy if exists "MMS users update active executions" on public.execution_records;
create policy "MMS users update active executions" on public.execution_records
for update to authenticated using ((select public.current_user_is_active()) and (deleted_at is null or (select public.current_user_is_admin())))
with check ((select public.current_user_is_active()) and (deleted_at is null or (select public.current_user_is_admin())));

do $$
declare t text;
begin
  foreach t in array array['drawings','inspections','dispatches','invoices','monthly_load_plans'] loop
    execute format('drop policy if exists %I on public.%I','MMS users read active '||t,t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.current_user_is_active()) and exists (select 1 from public.execution_records e where e.execution_id=%I.execution_id and (e.deleted_at is null or (select public.current_user_is_admin()))))','MMS users read active '||t,t,t);
    execute format('drop policy if exists %I on public.%I','MMS users insert '||t,t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select public.current_user_is_active()) and exists (select 1 from public.execution_records e where e.execution_id=%I.execution_id and e.deleted_at is null))','MMS users insert '||t,t,t);
    execute format('drop policy if exists %I on public.%I','MMS users update active '||t,t);
    execute format('create policy %I on public.%I for update to authenticated using ((select public.current_user_is_active()) and exists (select 1 from public.execution_records e where e.execution_id=%I.execution_id and e.deleted_at is null)) with check ((select public.current_user_is_active()) and exists (select 1 from public.execution_records e where e.execution_id=%I.execution_id and e.deleted_at is null))','MMS users update active '||t,t,t,t);
    execute format('drop policy if exists %I on public.%I','MMS admins delete '||t,t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select public.current_user_is_admin()))','MMS admins delete '||t,t);
  end loop;
end;
$$;

-- Limit profile edits to the user's display name; only active admins or
-- trusted database roles can change role, activation, or department.
drop policy if exists "Company users read profiles" on public.profiles;
drop policy if exists "Admins read profiles" on public.profiles;
drop policy if exists "Users read own profile" on public.profiles;
create policy "Admins read profiles" on public.profiles
for select to authenticated using ((select public.current_user_is_admin()));
create policy "Users read own profile" on public.profiles
for select to authenticated using (id=(select auth.uid()));

create or replace function public.protect_profile_role()
returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if (
    new.role is distinct from old.role
    or new.is_active is distinct from old.is_active
    or new.department is distinct from old.department
  ) and current_user not in ('postgres','service_role','supabase_admin')
      and not (select public.current_user_is_admin()) then
    raise exception 'Only administrators may change role, activation, or department';
  end if;
  return new;
end;
$$;
revoke all on function public.protect_profile_role() from public, anon, authenticated;
drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role before update of role,is_active,department on public.profiles
for each row execute function public.protect_profile_role();

revoke update on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;
grant update (role,is_active,department) on public.profiles to authenticated;
drop policy if exists "Admins update user roles" on public.profiles;
create policy "Admins update user roles" on public.profiles
for update to authenticated using ((select public.current_user_is_admin()))
with check ((select public.current_user_is_admin()));
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles
for update to authenticated using (id=(select auth.uid()) and (select public.current_user_is_active()))
with check (id=(select auth.uid()) and (select public.current_user_is_active()));

drop policy if exists "Users read own saved views" on public.saved_views;
create policy "Users read own saved views" on public.saved_views
for select to authenticated using (user_id=(select auth.uid()) and (select public.current_user_is_active()));
drop policy if exists "Users create own saved views" on public.saved_views;
create policy "Users create own saved views" on public.saved_views
for insert to authenticated with check (user_id=(select auth.uid()) and (select public.current_user_is_active()));
drop policy if exists "Users update own saved views" on public.saved_views;
create policy "Users update own saved views" on public.saved_views
for update to authenticated using (user_id=(select auth.uid()) and (select public.current_user_is_active()))
with check (user_id=(select auth.uid()) and (select public.current_user_is_active()));
drop policy if exists "Users delete own saved views" on public.saved_views;
create policy "Users delete own saved views" on public.saved_views
for delete to authenticated using (user_id=(select auth.uid()) and (select public.current_user_is_active()));

-- Restrict stored objects to known execution UUID folders and active parent records.
drop policy if exists "MMS users read drawings" on storage.objects;
create policy "MMS users read drawings" on storage.objects for select to authenticated
using (bucket_id='mms-drawings' and (select public.current_user_is_active()) and exists (
  select 1 from public.execution_records e
  where storage.objects.name like e.execution_id::text || '/%'
    and (e.deleted_at is null or (select public.current_user_is_admin()))
));
drop policy if exists "MMS users upload drawings" on storage.objects;
create policy "MMS users upload drawings" on storage.objects for insert to authenticated
with check (bucket_id='mms-drawings' and (select public.current_user_is_active()) and exists (
  select 1 from public.execution_records e
  where storage.objects.name like e.execution_id::text || '/%' and e.deleted_at is null
));
drop policy if exists "MMS users update drawings" on storage.objects;
create policy "MMS users update drawings" on storage.objects for update to authenticated
using (bucket_id='mms-drawings' and (select public.current_user_is_active()) and (select public.current_user_is_admin()))
with check (bucket_id='mms-drawings' and (select public.current_user_is_active()) and (select public.current_user_is_admin()));
drop policy if exists "MMS admins delete drawing files" on storage.objects;
create policy "MMS admins delete drawing files" on storage.objects for delete to authenticated
using (bucket_id='mms-drawings' and (select public.current_user_is_active()) and (select public.current_user_is_admin()));

-- The server computes tax from the row's configured GST rate.
create or replace function public.set_execution_total_rate()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  new.total_rate := round(new.basic_rate * (1 + new.gst_rate / 100), 2);
  return new;
end;
$$;
revoke all on function public.set_execution_total_rate() from public, anon, authenticated;
drop trigger if exists set_execution_total_rate on public.execution_records;
create trigger set_execution_total_rate before insert or update on public.execution_records
for each row execute function public.set_execution_total_rate();

-- Ensure the new audit table is never exposed without row-level authorization.
grant usage on schema public to authenticated;

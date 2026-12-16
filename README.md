# materialOS MMS

MaterialOS is a single-company Manufacturing Management System. The existing project dashboard remains available beside the MMS execution workspace.

## Run the local preview

Serve this folder over HTTP because the app uses JavaScript modules:

```powershell
python -m http.server 8000
```

Open `http://localhost:8000/?demo=1#execution` to use sample MMS records without connecting to Supabase. Demo changes stay in browser storage. The normal URL uses the Supabase settings in `config.js`.

For connected QA against the local Supabase stack, keep the browser configured for the local backend by opening `http://localhost:8000/?backend=local#execution`. The app's normal URL continues to use the hosted Supabase settings. To keep the local services bound to this computer, create a loopback-only Docker network once and start Supabase on it:

```powershell
npx.cmd --yes supabase@2.120.0 stop
docker network create -o "com.docker.network.bridge.host_binding_ipv4=127.0.0.1" mms-local-loopback
npx.cmd --yes supabase@2.120.0 start --network-id mms-local-loopback
```

If the Docker network already exists, skip its `docker network create` command. Stopping Supabase preserves its local database; do not enable Docker's TCP port 2375 for the optional Analytics service.

## Database setup

The migration files under `supabase/migrations` apply in timestamp order:

1. `20261006000100_materialos_foundation.sql` creates the original dashboard schema.
2. `20261006000200_mms_foundation.sql` creates the execution and related workflow tables.
3. `20261006000300_mms_workflows.sql` adds storage, duplicate review, and saved views.
4. `20261006000400_mms_completeness.sql` adds the remaining data fields, administration controls, audit logging, and transactional import RPC.

For local database work, install the Supabase CLI and Docker, then run `supabase start` followed by `supabase db reset`. To apply these migrations to a hosted project, link the project and use `supabase db push`. Hosted database changes count as deployment and are outside the work completed here.

The individual source scripts remain under `supabase/` for SQL Editor use. Apply them in the same order: `schema.sql`, `mms_phase1_schema.sql`, `mms_phase2_workflows.sql`, and `mms_phase3_completeness.sql`.

## Authentication and user setup

Turn off public sign-ups in Supabase Auth. Create the first account in Supabase Auth, then promote it in the SQL Editor:

```sql
update public.profiles set role = 'admin' where id = 'AUTH_USER_UUID';
```

The database guard permits trusted SQL Editor roles to perform this bootstrap update. Active administrators can create later accounts in the app through the `admin-create-user` Edge Function. The function uses the administrator's session for profile changes and the server-only service key for Auth account creation and rollback. Never put a service key in `config.js`.

Before using file features, confirm the private `mms-drawings` bucket and its policies exist. The Phase 2 SQL creates them. The browser uploads files after the execution row is saved; database rows in a workbook import commit together, while drawing uploads are handled separately by Supabase Storage.

## MMS modules

The app includes the project overview plus an MMS operations dashboard with selectable KPIs, the order register and detail view, global search and filters, drawings and revision metadata, inspections, dispatch, invoices, monthly load plans, administration, Excel/CSV import review, export, save/cancel protection, Realtime refresh, soft delete, and restore.

The database enforces active-account checks, role restrictions, core-field protection, duplicate rules, dispatch quantity rules, storage paths, audit logs, and server-calculated GST totals. The `admin-create-user` function is in `supabase/functions/admin-create-user`.

## Implementation and verification status

The app, SQL scripts, migrations, and Edge Function cover phases 0–16. JavaScript syntax and static HTML ID checks pass, the MMS SQL source scripts match their migrations, and all four migrations are recorded in local Supabase. A rollback-only database QA transaction imported 100 execution rows with 100 each of inspections, dispatches, invoices, and monthly plans; verified server GST calculation; confirmed standard users cannot import or change protected fields; and verified admin soft-delete and restore. The transaction rolled back. Database inspection confirmed RLS on MMS tables, Realtime publication coverage for MMS workflow tables, and a private drawings bucket limited to 5 MB JPG/JPEG/PDF files.

Phase 17 (full end-to-end QA) is complete against the v2 implementation plan. Authenticated local browser checks covered execution creation and server GST; linked drawings, inspections, dispatches, invoices, and monthly plans; private PDF upload and signed-URL preview; drawing revision history and approval; Excel header validation, exact-duplicate skipping, conflict preview and resolution; export download; rejected invalid saves; Save/Cancel and unsaved-change confirmation; dashboard KPI navigation; and Realtime synchronization between two signed-in browser tabs. A complete imported-order workflow connected all six MMS tables, appeared in dashboard KPIs, and reflected an inspection update in the second tab without manual refresh. Database checks confirmed one linked row per required table and audit entries for the workflow. Temporary QA accounts, sessions, rows, storage objects, and fixture files were removed; the two original local execution records remain. The 100-row transaction tests and UI checks left no QA database data behind.

Phase 18 deployment/go-live was intentionally not performed. Before deployment, the project owner must confirm the target Supabase project, credentials and migration plan, approved app origin and Auth redirect URLs, production storage/backups, and go-live approval. No hosted schema or production data was changed during this work.

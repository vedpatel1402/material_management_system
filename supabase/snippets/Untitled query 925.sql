SELECT
    n.nspname AS schema_name,
    p.proname AS function_name
FROM pg_proc p
JOIN pg_namespace n
    ON n.oid = p.pronamespace
WHERE pg_get_functiondef(p.oid)::text ILIKE '%is_trusted%';
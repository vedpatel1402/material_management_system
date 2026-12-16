SELECT
    n.nspname AS schema_name,
    p.proname AS function_name,
    p.prosrc AS source_code
FROM pg_proc p
JOIN pg_namespace n
    ON n.oid = p.pronamespace
WHERE p.prosrc ILIKE '%is_trusted%';
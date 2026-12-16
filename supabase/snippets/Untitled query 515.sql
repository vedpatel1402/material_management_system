SELECT
    schemaname,
    viewname,
    definition
FROM pg_views
WHERE definition ILIKE '%is_trusted%';
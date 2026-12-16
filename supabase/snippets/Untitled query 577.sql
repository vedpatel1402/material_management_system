SELECT
    n.nspname AS schema_name,
    p.proname AS function_name,
    p.prosrc AS source_code
FROM pg_proc p
JOIN pg_namespace n
    ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
      'protect_execution_record_core_fields',
      'protect_execution_duplicate_exception',
      'write_mms_audit_log',
      'set_execution_total_rate'
  )
  AND p.prosrc ILIKE '%is_trusted%';
  
-- Pastikan tidak ada fungsi internal yang dapat dieksekusi oleh PUBLIC, anon, atau authenticated
SELECT
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS args,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'write_admin_log',
    'expire_overdue_bookings',
    'list_orphaned_payment_proofs',
    'validate_slot_window',
    'get_peak_concurrent_bookings',
    'audit_admin_table_change',
    'enforce_booking_status_integrity',
    'prevent_profile_role_escalation',
    'handle_new_user',
    'is_admin',
    'get_available_slots',
    'create_booking',
    'submit_payment_proof',
    'cancel_my_booking',
    'admin_verify_payment',
    'admin_update_booking_status'
  )
ORDER BY p.proname;

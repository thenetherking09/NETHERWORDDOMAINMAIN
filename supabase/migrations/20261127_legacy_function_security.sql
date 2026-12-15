-- ============================================================
-- Legacy privileged-function + browser table access hardening
-- Safe to run repeatedly against an existing production database.
-- ============================================================

-- The application uses server-side APIs with service_role. Browser roles
-- must not have direct access to canonical public tables.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

alter default privileges in schema public
  revoke all on tables from anon, authenticated;
alter default privileges in schema public
  revoke all on sequences from anon, authenticated;

-- Older databases may contain these SECURITY DEFINER functions.
-- Revoke every client/public privilege without dropping unknown functions.
do $$
declare
  f record;
begin
  for f in
    select p.oid, n.nspname, p.proname,
           pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'record_vault_event',
        'record_visitor_event',
        'ensure_member_world_profile'
      )
  loop
    execute format(
      'revoke all on function %I.%I(%s) from public, anon, authenticated',
      f.nspname, f.proname, f.args
    );
  end loop;
end
$$;


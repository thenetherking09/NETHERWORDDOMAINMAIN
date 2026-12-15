-- NETHERWORLD CASTLE — CLEAR OLD DATABASE DATA
-- Run this ONLY when you intentionally want a clean castle database.
-- This removes DATA from the application's public tables but keeps the
-- database schema, tables, functions, indexes, RLS, and permissions.
--
-- IMPORTANT:
-- 1. Take a Supabase backup before running this.
-- 2. Run this AFTER NETHERWORLD_CASTLE_COMPLETE_DATABASE.sql has completed.
-- 3. This is destructive to application data: members, Signets, sessions,
--    NPCs, castle events, messages, gallery records, configuration, etc.
-- 4. It does NOT delete Supabase Auth users because auth.users is outside
--    the public application schema.
-- 5. It deliberately leaves the schema intact.
--
-- The operation is enabled below. If you only want to inspect the script,
-- change clear_old_data to false.

begin;

do $clear_old_data$
declare
  clear_old_data boolean := true;
  r record;
begin
  if not clear_old_data then
    raise notice 'Clear skipped: clear_old_data=false';
    return;
  end if;

  -- Truncate every application table in public. Supabase-managed auth/storage
  -- tables live outside public and are therefore not touched.
  --
  -- Exclusions protect extension-owned public objects if they exist.
  for r in
    select n.nspname as schema_name, c.relname as table_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r','p')
      and c.relispartition = false
      and c.relname not in (
        'spatial_ref_sys'
      )
  loop
    execute format(
      'truncate table %I.%I restart identity cascade',
      r.schema_name,
      r.table_name
    );
  end loop;

  -- Restore the castle's required singleton/default configuration rows.
  if to_regclass('public.realm_config') is not null then
    insert into public.realm_config (id)
    values (1)
    on conflict (id) do nothing;
  end if;

  if to_regclass('public.vault_metrics') is not null then
    insert into public.vault_metrics (vault)
    values ('Otm'), ('Cleave'), ('Tape')
    on conflict (vault) do nothing;
  end if;

  -- Restore the singleton castle authority configuration if the schema has it.
  if to_regclass('public.castle_authority_config') is not null then
    insert into public.castle_authority_config (id)
    values (1)
    on conflict (id) do nothing;
  end if;

  raise notice 'Old public application data cleared successfully.';
end;
$clear_old_data$;

commit;

-- After this completes, run the complete database SQL file again to seed
-- the canonical castle NPCs/configuration and establish the final castle state.

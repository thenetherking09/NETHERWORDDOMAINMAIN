-- NETHERWORLD CASTLE — PRODUCTION DATABASE ONE-PAGE VERIFICATION
-- READ ONLY. Run this in Supabase SQL Editor.
-- The final result is ONE compact PASS/FAIL table.
-- No schema/data is modified.

begin;
set local statement_timeout = '60s';

create temp table expected_tables(name text primary key);
insert into expected_tables(name) values
('realm_config'),
('members'),
('member_sessions'),
('member_saved_items'),
('member_collections'),
('member_collection_items'),
('member_activity'),
('vault_metrics'),
('visitor_metrics'),
('vault_events'),
('broadcasts'),
('moderation_actions'),
('admin_sessions'),
('rate_limits'),
('realm_state_events'),
('realm_messages'),
('oracle_memory'),
('oracle_story_progress'),
('contact_submissions'),
('member_world_profiles'),
('member_reputations'),
('member_permissions'),
('member_achievements'),
('world_npcs'),
('world_interactions'),
('member_npc_state'),
('world_trade_catalog'),
('world_inventory'),
('gallery_reward_pool'),
('member_gallery_cards'),
('royal_registry_history'),
('world_broadcast_events'),
('world_quests'),
('member_world_quests'),
('castle_rank_capacity'),
('castle_titles'),
('castle_authority_config'),
('castle_permission_catalog'),
('castle_chambers'),
('castle_chamber_access'),
('castle_chamber_invitations'),
('castle_chamber_themes'),
('imperial_decrees'),
('castle_realm_events'),
('castle_notifications'),
('castle_audit_log'),
('castle_family_links'),
('castle_rank_challenges'),
('castle_oracle_settings');

create temp table expected_functions(name text primary key);
insert into expected_functions(name) values
('broadcast_castle_realm_event'),
('castle_apply_registry_decree'),
('castle_assign_member_chamber'),
('castle_assign_rank'),
('castle_bind_sovereign'),
('castle_can_access_chamber'),
('castle_can_edit_chamber'),
('castle_end_family_link'),
('castle_has_permission'),
('castle_invite_to_chamber'),
('castle_is_sovereign'),
('castle_mark_notifications_read'),
('castle_publish_broadcast'),
('castle_rank_level'),
('castle_request_family_link'),
('castle_respond_chamber_invitation'),
('castle_respond_family_link'),
('castle_review_rank_challenge'),
('castle_revoke_chamber_access'),
('castle_set_chamber_access_level'),
('castle_set_chamber_visibility'),
('castle_set_member_permissions'),
('castle_set_rank_capacity'),
('castle_set_rank_challenge_mode'),
('castle_submit_rank_challenge'),
('castle_update_chamber_customization'),
('castle_update_member_display_name'),
('castle_update_oracle_settings'),
('castle_update_own_chamber'),
('castle_update_realm_config'),
('consume_rate_limit'),
('ensure_member_world_profile'),
('moderate_member'),
('prevent_castle_ledger_mutation'),
('purge_expired_admin_sessions'),
('purge_expired_rate_limits'),
('record_realm_event'),
('register_member'),
('resolve_castle_staff_interaction'),
('resolve_world_interaction'),
('resolve_world_quest'),
('royal_registry_update_member'),
('sacrifice_soul_tribute'),
('sync_world_quest_progress');

create temp table expected_rls(name text primary key);
insert into expected_rls(name) values
('admin_sessions'),
('broadcasts'),
('castle_audit_log'),
('castle_authority_config'),
('castle_chamber_access'),
('castle_chamber_invitations'),
('castle_chamber_themes'),
('castle_chambers'),
('castle_family_links'),
('castle_notifications'),
('castle_oracle_settings'),
('castle_permission_catalog'),
('castle_rank_capacity'),
('castle_rank_challenges'),
('castle_realm_events'),
('castle_titles'),
('contact_submissions'),
('gallery_reward_pool'),
('imperial_decrees'),
('member_achievements'),
('member_activity'),
('member_collection_items'),
('member_collections'),
('member_gallery_cards'),
('member_npc_state'),
('member_permissions'),
('member_reputations'),
('member_saved_items'),
('member_sessions'),
('member_world_profiles'),
('member_world_quests'),
('members'),
('moderation_actions'),
('oracle_memory'),
('oracle_story_progress'),
('rate_limits'),
('realm_config'),
('realm_messages'),
('realm_state_events'),
('royal_registry_history'),
('vault_events'),
('vault_metrics'),
('visitor_metrics'),
('world_broadcast_events'),
('world_interactions'),
('world_inventory'),
('world_npcs'),
('world_quests'),
('world_trade_catalog');

create temp table audit_results(
  check_name text primary key,
  status text not null,
  detail text not null
);

-- TABLES
insert into audit_results
select
 'Tables' ,
 case when count(*) = 0 then 'PASS' else 'FAIL' end,
 case when count(*) = 0 then 'All canonical tables exist'
      else 'Missing: ' || string_agg(name, ', ' order by name) end
from (
 select e.name
 from expected_tables e
 where to_regclass('public.'||e.name) is null
) x;

-- RLS
insert into audit_results
select
 'RLS',
 case when count(*) = 0 then 'PASS' else 'FAIL' end,
 case when count(*) = 0 then 'All canonical tables have RLS enabled'
      else 'RLS missing: ' || string_agg(name, ', ' order by name) end
from (
 select e.name
 from expected_rls e
 left join pg_class c on c.oid=to_regclass('public.'||e.name)
 where c.oid is null or not c.relrowsecurity
) x;

-- FUNCTIONS
insert into audit_results
select
 'Functions',
 case when count(*) = 0 then 'PASS' else 'FAIL' end,
 case when count(*) = 0 then 'All canonical functions exist'
      else 'Missing: ' || string_agg(name, ', ' order by name) end
from (
 select e.name
 from expected_functions e
 where not exists (
   select 1 from pg_proc p
   join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.proname=e.name
 )
) x;

-- CRITICAL API COLUMNS
insert into audit_results(check_name,status,detail)
select
 'API columns',
 case when count(*) = 0 then 'PASS' else 'FAIL' end,
 case when count(*) = 0 then 'realm_messages + castle_chambers required columns exist'
      else 'Missing: ' || string_agg(table_name||'.'||column_name, ', ' order by table_name,column_name) end
from (
 values
 ('realm_messages','rank'),
 ('realm_messages','chamber'),
 ('realm_messages','title'),
 ('realm_messages','channel'),
 ('castle_chambers','chamber_key'),
 ('castle_chambers','floor_number'),
 ('castle_chambers','owner_id'),
 ('castle_chambers','visibility_state'),
 ('castle_chambers','access_policy'),
 ('castle_chambers','invitation_policy')
) expected(table_name,column_name)
where not exists (
 select 1 from information_schema.columns c
 where c.table_schema='public'
 and c.table_name=expected.table_name
 and c.column_name=expected.column_name
);

-- ORACLE SETTINGS
insert into audit_results(check_name,status,detail)
select
 'Oracle settings',
 case
   when to_regclass('public.castle_oracle_settings') is null then 'FAIL'
   when exists (
     select 1 from information_schema.columns
     where table_schema='public' and table_name='castle_oracle_settings'
       and column_name in ('enabled','voice_enabled')
   ) then 'PASS'
   else 'FAIL'
 end,
 case
   when to_regclass('public.castle_oracle_settings') is null then 'castle_oracle_settings table missing'
   when exists (
     select 1 from information_schema.columns
     where table_schema='public' and table_name='castle_oracle_settings'
       and column_name in ('enabled','voice_enabled')
   ) then 'Oracle configuration table and controls exist'
   else 'enabled/voice_enabled controls missing'
 end;

-- SINGLETON CONFIG
insert into audit_results(check_name,status,detail)
select
 'Castle config',
 case when to_regclass('public.castle_authority_config') is not null
        and (select count(*) from public.castle_authority_config)=1
      then 'PASS' else 'FAIL' end,
 case when to_regclass('public.castle_authority_config') is null
      then 'castle_authority_config missing'
      else 'Rows: '||(select count(*)::text from public.castle_authority_config) end;

-- CLIENT EFFECTIVE TABLE PRIVILEGES
-- The castle APIs use the server-side service_role key. Browser roles must
-- not have effective table privileges on canonical public tables.
insert into audit_results
select
 'Client table grants',
 case when count(*) = 0 then 'PASS' else 'FAIL' end,
 case when count(*) = 0 then 'No effective anon/authenticated table privileges'
      else 'Client privileges: ' ||
           string_agg(role_name||':'||table_name||' ['||privileges||']', ', ' order by role_name,table_name) end
from (
  select
    r.role_name,
    e.name as table_name,
    array_to_string(array_remove(array[
      case when has_table_privilege(r.role_name, 'public.'||e.name, 'SELECT') then 'SELECT' end,
      case when has_table_privilege(r.role_name, 'public.'||e.name, 'INSERT') then 'INSERT' end,
      case when has_table_privilege(r.role_name, 'public.'||e.name, 'UPDATE') then 'UPDATE' end,
      case when has_table_privilege(r.role_name, 'public.'||e.name, 'DELETE') then 'DELETE' end,
      case when has_table_privilege(r.role_name, 'public.'||e.name, 'TRUNCATE') then 'TRUNCATE' end,
      case when has_table_privilege(r.role_name, 'public.'||e.name, 'REFERENCES') then 'REFERENCES' end,
      case when has_table_privilege(r.role_name, 'public.'||e.name, 'TRIGGER') then 'TRIGGER' end
    ], null), ', ') as privileges
  from (values ('anon'), ('authenticated')) r(role_name)
  cross join expected_tables e
) x
where privileges <> '';

-- PUBLIC EXECUTE ON SECURITY DEFINER FUNCTIONS
insert into audit_results
select
 'Privileged function grants',
 case when count(*) = 0 then 'PASS' else 'FAIL' end,
 case when count(*) = 0 then 'No SECURITY DEFINER functions are executable by PUBLIC'
      else 'PUBLIC EXECUTE: ' || string_agg(p.proname, ', ' order by p.proname) end
from pg_proc p
join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public'
  and p.prosecdef
  and has_function_privilege('public',p.oid,'EXECUTE');

-- FINAL SINGLE RESULT
select
  case when count(*) filter (where status='FAIL')=0 then 'PASS' else 'FAIL' end as overall_status,
  count(*) as checks,
  count(*) filter (where status='PASS') as passed,
  count(*) filter (where status='WARN') as warnings,
  count(*) filter (where status='FAIL') as failed,
  case when count(*) filter (where status='FAIL')=0
       then 'Production database passed all critical checks'
       else 'Production database has one or more critical failures; inspect failed rows below'
  end as summary
from audit_results;

select check_name,status,detail
from audit_results
order by case status when 'FAIL' then 1 when 'WARN' then 2 else 3 end, check_name;

commit;
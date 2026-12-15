-- NETHERWORLD CASTLE — PRODUCTION DATABASE READ-ONLY AUDIT
-- Generated from the current main branch complete database deployment.
-- This file DOES NOT modify the database.
-- Run it in Supabase SQL Editor against the production project.
-- It reports schema drift between the canonical repository SQL and the live public schema.

begin;
set local statement_timeout = '60s';

drop table if exists pg_temp.expected_tables;
drop table if exists pg_temp.expected_columns;
drop table if exists pg_temp.expected_functions;
drop table if exists pg_temp.expected_rls;

create temp table expected_tables(name text primary key);
insert into expected_tables(name) values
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

create temp table expected_columns(table_name text, column_name text, primary key(table_name,column_name));
insert into expected_columns(table_name,column_name) values
('admin_sessions','created_at'),
('admin_sessions','expires_at'),
('admin_sessions','id'),
('admin_sessions','last_seen_at'),
('admin_sessions','token_hash'),
('broadcasts','created_at'),
('broadcasts','created_by'),
('broadcasts','id'),
('broadcasts','message'),
('broadcasts','status'),
('broadcasts','telegram_message_id'),
('castle_audit_log','action'),
('castle_audit_log','actor_id'),
('castle_audit_log','created_at'),
('castle_audit_log','decree_id'),
('castle_audit_log','event_id'),
('castle_audit_log','id'),
('castle_audit_log','new_values'),
('castle_audit_log','previous_values'),
('castle_audit_log','reason'),
('castle_audit_log','source'),
('castle_audit_log','target_id'),
('castle_authority_config','id'),
('castle_authority_config','rank_challenge_mode'),
('castle_authority_config','sovereign_member_id'),
('castle_authority_config','updated_at'),
('castle_chamber_access','access_level'),
('castle_chamber_access','chamber_id'),
('castle_chamber_access','created_at'),
('castle_chamber_access','granted_by'),
('castle_chamber_access','member_id'),
('castle_chamber_invitations','chamber_id'),
('castle_chamber_invitations','created_at'),
('castle_chamber_invitations','expires_at'),
('castle_chamber_invitations','id'),
('castle_chamber_invitations','invited_by'),
('castle_chamber_invitations','invited_member_id'),
('castle_chamber_invitations','responded_at'),
('castle_chamber_invitations','status'),
('castle_chamber_themes','configuration'),
('castle_chamber_themes','enabled'),
('castle_chamber_themes','minimum_rank'),
('castle_chamber_themes','theme_code'),
('castle_chamber_themes','theme_tier'),
('castle_chambers','access_policy'),
('castle_chambers','chamber_key'),
('castle_chambers','created_at'),
('castle_chambers','customization'),
('castle_chambers','display_name'),
('castle_chambers','floor_number'),
('castle_chambers','id'),
('castle_chambers','invitation_policy'),
('castle_chambers','owner_id'),
('castle_chambers','rank_requirement'),
('castle_chambers','status'),
('castle_chambers','theme_tier'),
('castle_chambers','updated_at'),
('castle_chambers','visibility_state'),
('castle_family_links','created_at'),
('castle_family_links','id'),
('castle_family_links','member_id'),
('castle_family_links','related_member_id'),
('castle_family_links','relationship'),
('castle_family_links','status'),
('castle_family_links','updated_at'),
('castle_notifications','created_at'),
('castle_notifications','event_id'),
('castle_notifications','id'),
('castle_notifications','member_id'),
('castle_notifications','message'),
('castle_notifications','notification_type'),
('castle_notifications','read_at'),
('castle_notifications','title'),
('castle_oracle_settings','enabled'),
('castle_oracle_settings','id'),
('castle_oracle_settings','maintenance_message'),
('castle_oracle_settings','max_history'),
('castle_oracle_settings','memory_limit'),
('castle_oracle_settings','updated_at'),
('castle_oracle_settings','updated_by'),
('castle_oracle_settings','voice_enabled'),
('castle_permission_catalog','description'),
('castle_permission_catalog','is_admin_permission'),
('castle_permission_catalog','permission_code'),
('castle_permission_catalog','permission_group'),
('castle_permission_catalog','sovereign_only_grant'),
('castle_rank_capacity','capacity'),
('castle_rank_capacity','enabled'),
('castle_rank_capacity','rank_code'),
('castle_rank_capacity','title_gender'),
('castle_rank_capacity','updated_at'),
('castle_rank_challenges','challenger_id'),
('castle_rank_challenges','created_at'),
('castle_rank_challenges','id'),
('castle_rank_challenges','reason'),
('castle_rank_challenges','reviewed_at'),
('castle_rank_challenges','reviewed_by'),
('castle_rank_challenges','status'),
('castle_rank_challenges','target_member_id'),
('castle_rank_challenges','target_rank'),
('castle_realm_events','actor_id'),
('castle_realm_events','created_at'),
('castle_realm_events','decree_id'),
('castle_realm_events','event_type'),
('castle_realm_events','id'),
('castle_realm_events','payload'),
('castle_realm_events','severity'),
('castle_realm_events','target_id'),
('castle_titles','display_title'),
('castle_titles','enabled'),
('castle_titles','rank_code'),
('castle_titles','title_code'),
('castle_titles','title_gender'),
('gallery_reward_pool','active'),
('gallery_reward_pool','created_at'),
('gallery_reward_pool','duration_seconds'),
('gallery_reward_pool','id'),
('gallery_reward_pool','media_bucket'),
('gallery_reward_pool','media_path'),
('gallery_reward_pool','metadata'),
('gallery_reward_pool','rarity'),
('gallery_reward_pool','title'),
('gallery_reward_pool','tribute_cost'),
('gallery_reward_pool','weight'),
('imperial_decrees','action'),
('imperial_decrees','actor_id'),
('imperial_decrees','created_at'),
('imperial_decrees','decree_number'),
('imperial_decrees','id'),
('imperial_decrees','new_values'),
('imperial_decrees','previous_values'),
('imperial_decrees','realm_event_id'),
('imperial_decrees','reason'),
('imperial_decrees','target_id'),
('member_achievements','achievement_key'),
('member_achievements','description'),
('member_achievements','earned_at'),
('member_achievements','id'),
('member_achievements','member_id'),
('member_achievements','title'),
('member_activity','action'),
('member_activity','created_at'),
('member_activity','id'),
('member_activity','item_key'),
('member_activity','item_type'),
('member_activity','member_id'),
('member_activity','payload'),
('member_collection_items','collection_id'),
('member_collection_items','created_at'),
('member_collection_items','id'),
('member_collection_items','member_id'),
('member_collection_items','saved_item_id'),
('member_collections','created_at'),
('member_collections','description'),
('member_collections','id'),
('member_collections','member_id'),
('member_collections','name'),
('member_collections','updated_at'),
('member_gallery_cards','active'),
('member_gallery_cards','created_at'),
('member_gallery_cards','duration_seconds'),
('member_gallery_cards','id'),
('member_gallery_cards','media_bucket'),
('member_gallery_cards','media_path'),
('member_gallery_cards','member_id'),
('member_gallery_cards','rarity'),
('member_gallery_cards','reward_id'),
('member_gallery_cards','title'),
('member_gallery_cards','tribute_paid'),
('member_npc_state','defeated_at'),
('member_npc_state','hp_remaining'),
('member_npc_state','member_id'),
('member_npc_state','npc_id'),
('member_npc_state','updated_at'),
('member_permissions','expires_at'),
('member_permissions','granted'),
('member_permissions','granted_by'),
('member_permissions','granted_by_member_id'),
('member_permissions','member_id'),
('member_permissions','metadata'),
('member_permissions','permission'),
('member_permissions','revoked_at'),
('member_permissions','updated_at'),
('member_reputations','location'),
('member_reputations','member_id'),
('member_reputations','reputation'),
('member_reputations','updated_at'),
('member_saved_items','created_at'),
('member_saved_items','id'),
('member_saved_items','item_key'),
('member_saved_items','item_type'),
('member_saved_items','member_id'),
('member_saved_items','payload'),
('member_sessions','created_at'),
('member_sessions','expires_at'),
('member_sessions','id'),
('member_sessions','last_seen_at'),
('member_sessions','member_id'),
('member_sessions','token_hash'),
('member_world_profiles','chamber'),
('member_world_profiles','created_at'),
('member_world_profiles','floor_number'),
('member_world_profiles','member_id'),
('member_world_profiles','oracle_trust'),
('member_world_profiles','rank'),
('member_world_profiles','soul_tribute'),
('member_world_profiles','title'),
('member_world_profiles','title_code'),
('member_world_profiles','title_gender'),
('member_world_profiles','updated_at'),
('member_world_quests','accepted_at'),
('member_world_quests','claimed_at'),
('member_world_quests','completed_at'),
('member_world_quests','member_id'),
('member_world_quests','progress'),
('member_world_quests','quest_id'),
('member_world_quests','quest_key'),
('member_world_quests','status'),
('member_world_quests','updated_at'),
('members','display_name'),
('members','effects'),
('members','id'),
('members','is_banned'),
('members','is_flagged'),
('members','joined_at'),
('members','last_seen_at'),
('members','notes'),
('members','recovery_key_created_at'),
('members','recovery_key_hash'),
('members','signet'),
('members','status'),
('members','updated_at'),
('moderation_actions','action'),
('moderation_actions','created_at'),
('moderation_actions','id'),
('moderation_actions','member_id'),
('moderation_actions','reason'),
('rate_limits','attempts'),
('rate_limits','key'),
('rate_limits','updated_at'),
('rate_limits','window_started'),
('realm_config','featured_collections'),
('realm_config','gallery_portal_clips'),
('realm_config','hall_of_fame'),
('realm_config','id'),
('realm_config','special_effects'),
('realm_config','time_cycle_enabled'),
('realm_config','updated_at'),
('realm_messages','chamber'),
('realm_messages','channel'),
('realm_messages','created_at'),
('realm_messages','display_name'),
('realm_messages','id'),
('realm_messages','message'),
('realm_messages','rank'),
('realm_messages','status'),
('realm_messages','title'),
('realm_messages','visitor_key'),
('realm_state_events','action'),
('realm_state_events','created_at'),
('realm_state_events','event_type'),
('realm_state_events','flag'),
('realm_state_events','id'),
('realm_state_events','location'),
('realm_state_events','mood'),
('realm_state_events','payload'),
('realm_state_events','sigil'),
('realm_state_events','value'),
('realm_state_events','visitor_key'),
('royal_registry_history','changed_by'),
('royal_registry_history','created_at'),
('royal_registry_history','id'),
('royal_registry_history','member_id'),
('royal_registry_history','new_chamber'),
('royal_registry_history','new_permissions'),
('royal_registry_history','new_rank'),
('royal_registry_history','new_title'),
('royal_registry_history','old_chamber'),
('royal_registry_history','old_permissions'),
('royal_registry_history','old_rank'),
('royal_registry_history','old_title'),
('royal_registry_history','reason'),
('vault_events','clip_range'),
('vault_events','created_at'),
('vault_events','event_type'),
('vault_events','id'),
('vault_events','image_number'),
('vault_events','vault'),
('vault_events','visitor_key'),
('vault_metrics','clicks'),
('vault_metrics','clip_count'),
('vault_metrics','image_count'),
('vault_metrics','updated_at'),
('vault_metrics','vault'),
('vault_metrics','views'),
('visitor_metrics','first_seen'),
('visitor_metrics','id'),
('visitor_metrics','last_seen'),
('visitor_metrics','visit_count'),
('visitor_metrics','visitor_key'),
('world_broadcast_events','audience'),
('world_broadcast_events','broadcast_id'),
('world_broadcast_events','created_at'),
('world_broadcast_events','event_key'),
('world_broadcast_events','id'),
('world_broadcast_events','location'),
('world_broadcast_events','message'),
('world_broadcast_events','payload'),
('world_broadcast_events','voice_line'),
('world_interactions','created_at'),
('world_interactions','id'),
('world_interactions','interaction'),
('world_interactions','location'),
('world_interactions','member_id'),
('world_interactions','npc_id'),
('world_interactions','outcome'),
('world_inventory','id'),
('world_inventory','item_key'),
('world_inventory','member_id'),
('world_inventory','metadata'),
('world_inventory','quantity'),
('world_inventory','updated_at'),
('world_npcs','active'),
('world_npcs','available_actions'),
('world_npcs','created_at'),
('world_npcs','description'),
('world_npcs','faction'),
('world_npcs','id'),
('world_npcs','location'),
('world_npcs','metadata'),
('world_npcs','name'),
('world_npcs','personality'),
('world_npcs','rank_requirement'),
('world_npcs','required_permission'),
('world_npcs','updated_at'),
('world_quests','active'),
('world_quests','created_at'),
('world_quests','description'),
('world_quests','id'),
('world_quests','location'),
('world_quests','metadata'),
('world_quests','objective_interaction'),
('world_quests','objective_location'),
('world_quests','objective_target'),
('world_quests','objective_type'),
('world_quests','quest_key'),
('world_quests','rank_requirement'),
('world_quests','required_permission'),
('world_quests','reward_tribute'),
('world_quests','sort_order'),
('world_quests','title'),
('world_quests','updated_at'),
('world_trade_catalog','active'),
('world_trade_catalog','buy_price'),
('world_trade_catalog','item_key'),
('world_trade_catalog','rank_requirement'),
('world_trade_catalog','required_permission'),
('world_trade_catalog','sell_price'),
('world_trade_catalog','stock'),
('world_trade_catalog','title'),
('world_trade_catalog','updated_at');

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

-- ============================================================
-- 1. SUMMARY
-- ============================================================
select
  (select count(*) from expected_tables) as expected_tables,
  (select count(*) from expected_tables e join pg_class c on c.relname=e.name
     join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relkind in ('r','p')) as present_tables,
  (select count(*) from expected_columns) as expected_columns,
  (select count(*) from expected_columns e join information_schema.columns c
     on c.table_schema='public' and c.table_name=e.table_name and c.column_name=e.column_name) as present_columns,
  (select count(*) from expected_functions e join pg_proc p on p.proname=e.name
     join pg_namespace n on n.oid=p.pronamespace where n.nspname='public') as present_function_names,
  (select count(*) from expected_rls e join pg_class c on c.relname=e.name
     join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relrowsecurity) as rls_enabled_expected_tables;

-- ============================================================
-- 2. MISSING TABLES
-- ============================================================
select e.name as missing_table
from expected_tables e
left join pg_class c on c.relname=e.name
left join pg_namespace n on n.oid=c.relnamespace and n.nspname='public'
where c.oid is null
order by e.name;

-- ============================================================
-- 3. MISSING COLUMNS
-- ============================================================
select e.table_name, e.column_name as missing_column
from expected_columns e
left join information_schema.columns c
  on c.table_schema='public'
 and c.table_name=e.table_name
 and c.column_name=e.column_name
where c.column_name is null
order by e.table_name,e.column_name;

-- ============================================================
-- 4. EXPECTED FUNCTIONS MISSING BY NAME
-- ============================================================
select e.name as missing_function_name
from expected_functions e
where not exists (
  select 1 from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname=e.name
)
order by e.name;

-- ============================================================
-- 5. EXPECTED RLS TABLES THAT ARE NOT PROTECTED
-- ============================================================
select e.name as rls_missing_table
from expected_rls e
join pg_class c on c.relname=e.name
join pg_namespace n on n.oid=c.relnamespace and n.nspname='public'
where not c.relrowsecurity
order by e.name;

-- ============================================================
-- 6. CLIENT-ROLE GRANT AUDIT
-- Expected castle tables should not accidentally expose direct
-- table privileges to anon/authenticated unless the repository SQL
-- explicitly grants them.
-- ============================================================
select
  grantee,
  table_name,
  string_agg(privilege_type, ', ' order by privilege_type) as privileges
from information_schema.role_table_grants
where table_schema='public'
  and grantee in ('anon','authenticated')
  and table_name in (select name from expected_tables)
group by grantee,table_name
order by table_name,grantee;

-- ============================================================
-- 7. SECURITY-DEFINER FUNCTIONS WITH PUBLIC EXECUTE
-- These are high-risk and should normally be explicitly revoked
-- from PUBLIC when used as privileged application functions.
-- ============================================================
select
  n.nspname as schema_name,
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as arguments
from pg_proc p
join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public'
  and p.prosecdef
  and has_function_privilege('public', p.oid, 'EXECUTE')
order by p.proname;

-- ============================================================
-- 8. IMPORTANT CASTLE SINGLETONS / CONFIG
-- ============================================================
create temp table audit_singletons(
  object_name text,
  exists_now boolean,
  row_count bigint
);

do $$
declare
  t text;
  obj text;
  cnt bigint;
begin
  foreach t in array array[
    'public.castle_authority_config',
    'public.castle_oracle_settings',
    'public.realm_config'
  ] loop
    obj := t;
    if to_regclass(t) is null then
      insert into audit_singletons values (obj,false,null);
    else
      execute format('select count(*) from %s',t) into cnt;
      insert into audit_singletons values (obj,true,cnt);
    end if;
  end loop;
end
$$;

select * from audit_singletons order by object_name;
-- ============================================================
-- 9. ORACLE SETTINGS SHAPE
-- ============================================================
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema='public'
  and table_name='castle_oracle_settings'
order by ordinal_position;

-- ============================================================
-- 10. REALM MESSAGE API SHAPE
-- ============================================================
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema='public'
  and table_name='realm_messages'
order by ordinal_position;

-- ============================================================
-- 11. CASTLE CHAMBER API SHAPE
-- ============================================================
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema='public'
  and table_name='castle_chambers'
order by ordinal_position;
commit;

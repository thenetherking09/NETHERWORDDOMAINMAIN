-- NETHERWORLD CASTLE COMPLETE DATABASE SQL BUNDLE
-- Source: the ordered migration files in supabase/migrations/
-- Intended for a database with the repository's existing base schema.
-- Apply once, in this exact order. This bundle has not been executed or tested.
-- Historical RPG tables/data are retained; active outer-realm routes and features
-- are retired in application code rather than destructive database deletion.



-- ============================================================================
-- SOURCE MIGRATION: supabase/migrations/20261118_member_library.sql
-- ============================================================================

-- Signet-linked personal Grimoire collections and activity.
-- Run this migration in the Supabase SQL Editor before deploying the feature.

create table if not exists public.member_collections (
    id uuid primary key default gen_random_uuid(),
    member_id uuid not null references public.members(id) on delete cascade,
    name text not null check (char_length(name) between 1 and 60),
    description text not null default '',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (member_id, name)
);
create index if not exists member_collections_member_created_idx
    on public.member_collections (member_id, created_at desc);
alter table public.member_collections enable row level security;

create table if not exists public.member_collection_items (
    id uuid primary key default gen_random_uuid(),
    member_id uuid not null references public.members(id) on delete cascade,
    collection_id uuid not null references public.member_collections(id) on delete cascade,
    saved_item_id uuid not null references public.member_saved_items(id) on delete cascade,
    created_at timestamptz not null default now(),
    unique (collection_id, saved_item_id)
);
create index if not exists member_collection_items_member_idx
    on public.member_collection_items (member_id, created_at desc);
create index if not exists member_collection_items_collection_idx
    on public.member_collection_items (collection_id);
alter table public.member_collection_items enable row level security;

create table if not exists public.member_activity (
    id bigint generated always as identity primary key,
    member_id uuid not null references public.members(id) on delete cascade,
    action text not null check (action in ('saved','unsaved','collection_created','collection_item_added','collection_item_removed','collection_renamed','collection_deleted','viewed','oracle_response','story_opened')),
    item_type text check (item_type is null or item_type in ('image','clip','oracle_response','story')),
    item_key text,
    payload jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);
create index if not exists member_activity_member_created_idx
    on public.member_activity (member_id, created_at desc);
alter table public.member_activity enable row level security;



grant all on table public.member_collections, public.member_collection_items, public.member_activity to service_role;
grant usage, select on sequence public.member_activity_id_seq to service_role;

-- Private member data is accessed only through the server using the service role.
revoke all on public.member_collections from anon, authenticated;
revoke all on public.member_collection_items from anon, authenticated;
revoke all on public.member_activity from anon, authenticated;


-- Admin-curated public Gallery collections.
alter table public.realm_config add column if not exists featured_collections jsonb not null default '[]'::jsonb;



-- ============================================================================
-- SOURCE MIGRATION: supabase/migrations/20261121_castle_only_refactor.sql
-- ============================================================================

-- NETHERWORLD CASTLE — castle-only world and household migration
-- Run after COMPLETE_SCHEMA.sql and MIGRATION_UNIFIED_REALM_2026-11-19.sql.
-- This migration preserves existing member records and historical interaction rows.
begin;

-- Reclassify existing inhabitants as castle household staff and guards.
alter table public.world_npcs drop constraint if exists world_npcs_location_check;

update public.world_npcs
set location = case
  when name ilike '%Mara the Bone-Merchant%' then 'grand_hall'
  when name ilike '%Ashen Beggar%' then 'grand_hall'
  when name ilike '%Wailing Huntsman%' then 'castle_gate'
  when name ilike '%Hollow Stag-Keeper%' then 'gallery_wing'
  when name ilike '%Veiled Acolyte%' then 'imperial_sanctum'
  when name ilike '%Keeper of Ashes%' then 'gallery_wing'
  else 'grand_hall'
end;

update public.world_npcs
set
  name = case
    when name ilike '%Mara the Bone-Merchant%' then 'Mara, Senior Chambermaid'
    when name ilike '%Ashen Beggar%' then 'The Ashen Guide'
    when name ilike '%Wailing Huntsman%' then 'Captain Rowan, Gate Guard'
    when name ilike '%Hollow Stag-Keeper%' then 'The Stag-Keeper, Gallery Attendant'
    when name ilike '%Veiled Acolyte%' then 'The Veiled Imperial Attendant'
    when name ilike '%Keeper of Ashes%' then 'Keeper of Ashes, Archive Attendant'
    else name
  end,
  description = case
    when name ilike '%Mara the Bone-Merchant%' then 'A senior chambermaid responsible for preparing guest chambers, maintaining household order, and assisting visitors on the first floor.'
    when name ilike '%Ashen Beggar%' then 'A quiet castle guide who knows the public halls, stairways, galleries, and ceremonial routes throughout the keep.'
    when name ilike '%Wailing Huntsman%' then 'A disciplined gate guard who welcomes arrivals, verifies entry standing, and directs visitors to the Grand Guest Hall.'
    when name ilike '%Hollow Stag-Keeper%' then 'A composed gallery attendant who assists visitors with the ten archive corridors and the Hall of Fame.'
    when name ilike '%Veiled Acolyte%' then 'A formal imperial attendant who serves the Imperial Sanctum and guides authorized visitors to the proper chambers.'
    when name ilike '%Keeper of Ashes%' then 'An archive attendant who maintains gallery records, collection order, and the Hall of Fame.'
    else description
  end,
  faction = 'Castle Household',
  personality = case
    when name ilike '%Mara the Bone-Merchant%' then 'Warm, attentive, discreet, and meticulous about household service.'
    when name ilike '%Ashen Beggar%' then 'Soft-spoken, patient, observant, and knowledgeable about castle routes.'
    when name ilike '%Wailing Huntsman%' then 'Formal, vigilant, courteous, and firm about entry permissions.'
    when name ilike '%Hollow Stag-Keeper%' then 'Measured, knowledgeable, and protective of the gallery collections.'
    when name ilike '%Veiled Acolyte%' then 'Ceremonial, composed, respectful, and mindful of imperial privacy.'
    when name ilike '%Keeper of Ashes%' then 'Scholarly, reserved, and precise about archive matters.'
    else coalesce(personality,'Courteous and attentive to castle duties.')
  end,
  available_actions = array['talk','help','navigate']::text[],
  rank_requirement = null,
  required_permission = case when name ilike '%Veiled Acolyte%' then 'chamber.imperial' else null end,
  metadata = coalesce(metadata,'{}'::jsonb) || case
    when name ilike '%Mara the Bone-Merchant%' then jsonb_build_object(
      'legacy_name','Mara the Bone-Merchant','role','senior_chambermaid',
      'destination','First Floor Guest Chambers',
      'directions','From the Grand Hall, follow the eastern household corridor to the guest chambers.'
    )
    when name ilike '%Ashen Beggar%' then jsonb_build_object(
      'legacy_name','The Ashen Beggar','role','castle_guide',
      'destination','Oracle Walkway',
      'directions','Remain on the First Floor and follow the western gallery passage to the Oracle Walkway.'
    )
    when name ilike '%Wailing Huntsman%' then jsonb_build_object(
      'legacy_name','The Wailing Huntsman','role','gate_guard',
      'destination','Grand Guest Hall',
      'directions','Pass through the inner gate and continue along the main entrance passage to the Grand Guest Hall.'
    )
    when name ilike '%Hollow Stag-Keeper%' then jsonb_build_object(
      'legacy_name','The Hollow Stag-Keeper','role','gallery_attendant',
      'destination','Second Floor Gallery Wing',
      'directions','Take the main staircase to the Second Floor. The ten gallery corridors branch from the Gallery Wing.'
    )
    when name ilike '%Veiled Acolyte%' then jsonb_build_object(
      'legacy_name','The Veiled Acolyte','role','imperial_attendant',
      'destination','Imperial Chamber',
      'directions','The Imperial Chamber lies within the Third Floor Imperial Sanctum. Entry is restricted by imperial permission.'
    )
    when name ilike '%Keeper of Ashes%' then jsonb_build_object(
      'legacy_name','The Keeper of Ashes','role','archive_attendant',
      'destination','Hall of Fame',
      'directions','Proceed to the Second Floor Gallery Wing and follow the gold-trimmed corridor to the Hall of Fame.'
    )
    else jsonb_build_object('role',coalesce(metadata->>'role','castle_staff'))
  end,
  updated_at = now();

alter table public.world_npcs
  add constraint world_npcs_location_check
  check (location in (
    'castle_gate','grand_hall','oracle_walkway','envoy_walkway',
    'community_hall','gallery_wing','chamber_of_souls','imperial_sanctum'
  ));

alter table public.world_npcs
  alter column available_actions set default array['talk','help','navigate']::text[];

-- The Imperial Attendant is visible only to members explicitly permitted into the Sanctum.
update public.world_npcs
set required_permission = 'chamber.imperial', rank_requirement = null, updated_at = now()
where metadata->>'role' = 'imperial_attendant';

insert into public.member_permissions(member_id,permission,granted,granted_by,metadata)
select member_id,'chamber.imperial',true,'system',jsonb_build_object('reason','Initial sovereign access to the Imperial Sanctum')
from public.member_world_profiles
where rank = 'Emperor'
on conflict(member_id,permission) do update
set granted = true, updated_at = now();

-- The old gameplay catalog and quest records are retained as inactive history.
update public.world_trade_catalog set active = false, updated_at = now() where active = true;
update public.world_quests set active = false, updated_at = now() where active = true;
update public.gallery_reward_pool set active = false where active = true;
update public.member_world_quests
set status = 'abandoned', updated_at = now()
where status in ('active','completed');

-- No public or service API should be able to invoke the retired RPG reward loops.
do $$
declare fn record;
begin
  for fn in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'resolve_world_interaction',
        'sacrifice_soul_tribute',
        'sync_world_quest_progress',
        'resolve_world_quest'
      )
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', fn.signature);
  end loop;
end;
$$;

-- Safe replacement interaction: talk, household assistance, and castle directions only.
create or replace function public.resolve_castle_staff_interaction(
  p_member_id uuid,
  p_location text,
  p_npc_id uuid,
  p_interaction text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  npc public.world_npcs;
  profile public.member_world_profiles;
  v_role text;
  v_destination text;
  v_directions text;
  v_message text;
begin
  if p_location not in (
    'castle_gate','grand_hall','oracle_walkway','envoy_walkway',
    'community_hall','gallery_wing','chamber_of_souls','imperial_sanctum'
  ) then
    raise exception 'Invalid castle location';
  end if;
  if p_interaction not in ('talk','help','navigate') then
    raise exception 'Only conversation, assistance, and castle directions are available';
  end if;

  if not exists (
    select 1 from public.members
    where id = p_member_id and status = 'active' and is_banned = false
  ) then
    raise exception 'Member not active';
  end if;

  select * into npc
  from public.world_npcs
  where id = p_npc_id and location = p_location and active = true
  for update;
  if not found then raise exception 'Castle staff member not found'; end if;

  select * into profile
  from public.member_world_profiles
  where member_id = p_member_id;
  if not found then raise exception 'Member profile not found'; end if;

  if npc.rank_requirement is not null
     and array_position(array['Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor'],profile.rank)
       < array_position(array['Commoner','Baron','Viscount','Count','Marquise','King','Emperor'],npc.rank_requirement) then
    raise exception 'This staff member serves a restricted chamber';
  end if;

  if npc.required_permission is not null and not exists (
    select 1 from public.member_permissions
    where member_id = p_member_id
      and permission = npc.required_permission
      and granted = true
  ) then
    raise exception 'Permission required';
  end if;

  v_role := coalesce(npc.metadata->>'role','castle_staff');
  v_destination := nullif(npc.metadata->>'destination','');
  v_directions := nullif(npc.metadata->>'directions','');

  if p_interaction = 'talk' then
    v_message := npc.name || ' offers a respectful greeting.';
  elsif p_interaction = 'help' then
    v_message := npc.name || ' is ready to assist with duties appropriate to the role of ' ||
      replace(v_role,'_',' ') || '.';
  else
    if v_destination is null or v_directions is null then
      v_message := npc.name || ' can provide directions within the castle, but has no further route recorded.';
    else
      v_message := npc.name || ' can direct visitors to ' || v_destination || '. ' || v_directions;
    end if;
  end if;

  insert into public.world_interactions(member_id,npc_id,location,interaction,outcome)
  values (
    p_member_id,p_npc_id,p_location,p_interaction,
    jsonb_build_object(
      'message',v_message,
      'role',v_role,
      'destination',v_destination,
      'visitorRank',profile.rank,
      'visitorTitle',profile.title
    )
  );

  return jsonb_build_object(
    'message',v_message,
    'npcName',npc.name,
    'role',v_role,
    'location',p_location,
    'destination',v_destination,
    'directions',v_directions,
    'visitorRank',profile.rank,
    'visitorTitle',profile.title
  );
end;
$$;

revoke all on function public.resolve_castle_staff_interaction(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.resolve_castle_staff_interaction(uuid,text,uuid,text) to service_role;

commit;



-- ============================================================================
-- SOURCE MIGRATION: supabase/migrations/20261122_castle_authority_system.sql
-- ============================================================================

-- NETHERWORLD CASTLE — authority, permissions, chambers and imperial ledger
-- Run AFTER COMPLETE_SCHEMA.sql, MIGRATION_UNIFIED_REALM_2026-11-19.sql,
-- and 20261121_castle_only_refactor.sql.
-- This migration adds functional data structures and server-only RPCs.
-- It preserves existing members and history. It does not reset application data.

begin;

-- ---------------------------------------------------------------------------
-- Canonical rank ladder. Rank is hierarchy; title is the member's display form.
-- ---------------------------------------------------------------------------
alter table public.member_world_profiles
  drop constraint if exists member_world_profiles_rank_check;

update public.member_world_profiles
set rank = 'Marquis'
where rank = 'Marquise';

alter table public.member_world_profiles
  add constraint member_world_profiles_rank_check
  check (rank in ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor'));

alter table public.member_world_profiles
  add column if not exists title_gender text not null default 'male'
    check (title_gender in ('male','female','neutral')),
  add column if not exists title_code text,
  add column if not exists floor_number smallint not null default 1
    check (floor_number between 0 and 3);

-- Keep NPC service restrictions aligned with the canonical noble hierarchy.
alter table public.world_npcs
  drop constraint if exists world_npcs_rank_requirement_check;
update public.world_npcs set rank_requirement='Marquis'
where rank_requirement='Marquise';
alter table public.world_npcs
  add constraint world_npcs_rank_requirement_check
  check (rank_requirement is null or rank_requirement in
    ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor'));

create table if not exists public.castle_rank_capacity (
  rank_code text not null check (rank_code in ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor')),
  title_gender text not null check (title_gender in ('male','female','neutral')),
  capacity integer,
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (rank_code,title_gender),
  check (capacity is null or capacity >= 0)
);

insert into public.castle_rank_capacity(rank_code,title_gender,capacity) values
 ('Commoner','male',null),('Commoner','female',null),('Commoner','neutral',null),
 ('Baron','male',5000),('Baron','female',5000),('Baron','neutral',5000),
 ('Viscount','male',2500),('Viscount','female',2500),('Viscount','neutral',2500),
 ('Count','male',1000),('Count','female',1000),('Count','neutral',1000),
 ('Marquis','male',500),('Marquis','female',500),('Marquis','neutral',500),
 ('Duke','male',250),('Duke','female',250),('Duke','neutral',250),
 ('King','male',100),('King','female',100),('King','neutral',100),
 ('Emperor','male',1),('Emperor','female',1),('Emperor','neutral',0)
on conflict (rank_code,title_gender) do nothing;

create table if not exists public.castle_titles (
  title_code text primary key,
  rank_code text not null check (rank_code in ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor')),
  title_gender text not null check (title_gender in ('male','female','neutral')),
  display_title text not null unique,
  enabled boolean not null default true
);

insert into public.castle_titles(title_code,rank_code,title_gender,display_title) values
 ('commoner','Commoner','neutral','Commoner'),
 ('baron','Baron','male','Baron'),('baroness','Baron','female','Baroness'),
 ('viscount','Viscount','male','Viscount'),('viscountess','Viscount','female','Viscountess'),
 ('count','Count','male','Count'),('countess','Count','female','Countess'),
 ('marquis','Marquis','male','Marquis'),('marchioness','Marquis','female','Marchioness'),
 ('duke','Duke','male','Duke'),('duchess','Duke','female','Duchess'),
 ('king','King','male','King'),('queen','King','female','Queen'),
 ('emperor','Emperor','male','Emperor'),('empress','Emperor','female','Empress')
on conflict (title_code) do nothing;

create table if not exists public.castle_authority_config (
  id integer primary key default 1 check (id = 1),
  sovereign_member_id uuid references public.members(id) on delete restrict,
  rank_challenge_mode text not null default 'OFF'
    check (rank_challenge_mode in ('OFF','EMPEROR_ONLY','APPROVAL_REQUIRED','AUTOMATIC')),
  updated_at timestamptz not null default now()
);

-- Legacy Emperor ranks are not proof of ownership. Temporarily move all
-- legacy Emperor records to the highest ordinary rank; the configured owner
-- is restored to Emperor only through the authenticated Signet bootstrap.
update public.member_world_profiles
set rank='King',title='King',title_code='king',title_gender='male',floor_number=2
where rank='Emperor';

-- Never infer the sovereign from whichever account happens to hold Emperor.
-- NETHER_EMPEROR_SIGNET must explicitly identify the founder's authenticated Signet.
insert into public.castle_authority_config(id)
values (1) on conflict (id) do nothing;
update public.member_world_profiles set floor_number = case
  when rank='Emperor' then 3 when rank in ('King','Duke','Marquis') then 2 else 1 end;


create table if not exists public.castle_permission_catalog (
  permission_code text primary key,
  description text not null,
  permission_group text not null,
  is_admin_permission boolean not null default false,
  sovereign_only_grant boolean not null default false
);

insert into public.castle_permission_catalog(permission_code,description,permission_group,is_admin_permission,sovereign_only_grant) values
 ('ADMIN_USERS','Manage member accounts and member records','administration',true,true),
 ('ADMIN_GALLERY','Manage gallery corridors and collections','administration',true,true),
 ('ADMIN_ORACLE','Manage Oracle configuration and records','administration',true,true),
 ('ADMIN_COMMUNITY','Manage community content and moderation queues','administration',true,true),
 ('ADMIN_CHAMBERS','Manage chamber configuration and access','administration',true,true),
 ('ADMIN_BROADCAST','Create and manage realm broadcasts','administration',true,true),
 ('ADMIN_STATISTICS','View realm statistics and reports','administration',true,true),
 ('ADMIN_MODERATION','Flag, suspend and moderate members','administration',true,true),
 ('ADMIN_SYSTEM','Manage system configuration','administration',true,true),
 ('chamber.imperial','Enter the Imperial Sanctum','chambers',true,true),
 ('chamber.special','Enter designated restricted chambers','chambers',false,true),
 ('gallery.hall_of_fame','Access restricted Hall of Fame materials','gallery',false,true),
 ('community.council','Participate in council functions','community',false,true),
 ('oracle.deep_archive','Access deep Oracle archive material','oracle',false,false),
 ('oracle.memory_vault','Access the Oracle memory vault','oracle',false,false),
 ('oracle.vision_chamber','Use the Oracle vision chamber','oracle',false,false),
 ('oracle.creation_chamber','Use the Oracle creation chamber','oracle',false,false),
 ('contact.priority','Receive priority correspondence handling','contact',false,false),
 ('contact.high_priority','Receive high-priority correspondence handling','contact',false,false),
 ('contact.royal_correspondence','Use royal correspondence channels','contact',false,false),
 ('contact.direct_royal_channel','Use the direct royal channel','contact',false,false),
 ('gallery.special_download','Download restricted gallery materials','gallery',false,false),
 ('gallery.bind_relic','Bind gallery relics to the Grimoire','gallery',false,false),
 ('archive.forbidden','Access forbidden archive materials','archive',false,true)
on conflict (permission_code) do update set
 description=excluded.description,permission_group=excluded.permission_group,
 is_admin_permission=excluded.is_admin_permission,
 sovereign_only_grant=excluded.sovereign_only_grant;

alter table public.member_permissions
  add column if not exists granted_by_member_id uuid references public.members(id) on delete set null,
  add column if not exists revoked_at timestamptz,
  add column if not exists expires_at timestamptz;

create index if not exists member_permissions_active_idx
  on public.member_permissions(member_id,permission)
  where granted=true and revoked_at is null;

-- ---------------------------------------------------------------------------
-- Chambers: ownership, theme tier, visibility and access are independent.
-- ---------------------------------------------------------------------------
create table if not exists public.castle_chambers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.members(id) on delete cascade,
  chamber_key text not null unique,
  display_name text not null,
  floor_number smallint not null default 0 check (floor_number between 0 and 3),
  theme_tier text not null default 'common'
    check (theme_tier in ('common','baron','viscount','count','marquis','duke','royal','imperial')),
  visibility_state text not null default 'DISCOVERABLE_LOCKED'
    check (visibility_state in ('PUBLIC','DISCOVERABLE_LOCKED')),
  rank_requirement text
    check (rank_requirement is null or rank_requirement in ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor')),
  access_policy text not null default 'OWNER_AND_INVITED'
    check (access_policy in ('OWNER_ONLY','OWNER_AND_INVITED','RANK_AND_INVITED','PUBLIC_READ_ONLY')),
  invitation_policy text not null default 'OWNER'
    check (invitation_policy in ('OWNER','OWNER_OR_ADMIN','SOVEREIGN')),
  customization jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('active','archived','locked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists castle_chambers_owner_idx on public.castle_chambers(owner_id);
create index if not exists castle_chambers_floor_idx on public.castle_chambers(floor_number,status);

create table if not exists public.castle_chamber_access (
  chamber_id uuid not null references public.castle_chambers(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  access_level text not null default 'VISITOR' check (access_level in ('VISITOR','EDITOR','STEWARD')),
  granted_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key(chamber_id,member_id)
);

create table if not exists public.castle_chamber_invitations (
  id uuid primary key default gen_random_uuid(),
  chamber_id uuid not null references public.castle_chambers(id) on delete cascade,
  invited_member_id uuid not null references public.members(id) on delete cascade,
  invited_by uuid not null references public.members(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending','accepted','declined','revoked','expired')),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique(chamber_id,invited_member_id)
);

create table if not exists public.castle_chamber_themes (
  theme_code text primary key,
  minimum_rank text not null check (minimum_rank in ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor')),
  theme_tier text not null,
  configuration jsonb not null default '{}'::jsonb,
  enabled boolean not null default true
);
insert into public.castle_chamber_themes(theme_code,minimum_rank,theme_tier) values
 ('medieval_common','Commoner','common'),('baronial','Baron','baron'),
 ('viscountial','Viscount','viscount'),('comital','Count','count'),
 ('marquisate','Marquis','marquis'),('ducal','Duke','duke'),
 ('royal','King','royal'),('imperial','Emperor','imperial')
on conflict(theme_code) do nothing;

-- ---------------------------------------------------------------------------
-- Permanent event, decree, notification and audit records.
-- ---------------------------------------------------------------------------
create table if not exists public.imperial_decrees (
  id uuid primary key default gen_random_uuid(),
  decree_number bigint generated always as identity unique,
  actor_id uuid references public.members(id) on delete set null,
  target_id uuid references public.members(id) on delete set null,
  action text not null,
  previous_values jsonb not null default '{}'::jsonb,
  new_values jsonb not null default '{}'::jsonb,
  reason text,
  realm_event_id bigint,
  created_at timestamptz not null default now()
);
create index if not exists imperial_decrees_created_idx on public.imperial_decrees(created_at desc);

create table if not exists public.castle_realm_events (
  id bigint generated always as identity primary key,
  event_type text not null,
  severity text not null default 'MINOR' check (severity in ('MINOR','MODERATE','MAJOR','IMPERIAL')),
  actor_id uuid references public.members(id) on delete set null,
  target_id uuid references public.members(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  decree_id uuid references public.imperial_decrees(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists castle_realm_events_created_idx on public.castle_realm_events(created_at desc);
create index if not exists castle_realm_events_type_idx on public.castle_realm_events(event_type,created_at desc);

alter table public.imperial_decrees
  drop constraint if exists imperial_decrees_realm_event_id_fkey;
alter table public.imperial_decrees
  add constraint imperial_decrees_realm_event_id_fkey
  foreign key(realm_event_id) references public.castle_realm_events(id) on delete set null;

create table if not exists public.castle_notifications (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.members(id) on delete cascade,
  event_id bigint references public.castle_realm_events(id) on delete set null,
  notification_type text not null,
  title text not null,
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists castle_notifications_member_idx
  on public.castle_notifications(member_id,created_at desc);

create table if not exists public.castle_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.members(id) on delete set null,
  target_id uuid references public.members(id) on delete set null,
  action text not null,
  previous_values jsonb not null default '{}'::jsonb,
  new_values jsonb not null default '{}'::jsonb,
  reason text,
  source text not null default 'api',
  decree_id uuid references public.imperial_decrees(id) on delete set null,
  event_id bigint references public.castle_realm_events(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists castle_audit_actor_idx on public.castle_audit_log(actor_id,created_at desc);
create index if not exists castle_audit_target_idx on public.castle_audit_log(target_id,created_at desc);

create table if not exists public.castle_family_links (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  related_member_id uuid not null references public.members(id) on delete cascade,
  relationship text not null,
  status text not null default 'pending' check (status in ('pending','accepted','declined','ended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(member_id <> related_member_id),
  unique(member_id,related_member_id,relationship)
);

create table if not exists public.castle_rank_challenges (
  id uuid primary key default gen_random_uuid(),
  challenger_id uuid not null references public.members(id) on delete cascade,
  target_rank text not null check (target_rank in ('Baron','Viscount','Count','Marquis','Duke','King')),
  status text not null default 'pending' check (status in ('pending','approved','rejected','completed','cancelled')),
  reason text,
  reviewed_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- Existing chambers remain member-owned and are represented without exposing
-- their private contents. Users can later customize only within their theme tier.
insert into public.castle_chambers(owner_id,chamber_key,display_name,floor_number,theme_tier,visibility_state,rank_requirement,access_policy)
select p.member_id,'member:'||p.member_id::text,
       coalesce(nullif(p.chamber,''),'Chamber of Souls'),
       case when p.rank='Emperor' then 3 when p.rank in ('King','Duke','Marquis') then 2 else 1 end,
       case p.rank when 'Emperor' then 'imperial' when 'King' then 'royal'
         when 'Duke' then 'duke' when 'Marquis' then 'marquis'
         when 'Count' then 'count' when 'Viscount' then 'viscount'
         when 'Baron' then 'baron' else 'common' end,
       'DISCOVERABLE_LOCKED',p.rank,'OWNER_AND_INVITED'
from public.member_world_profiles p
on conflict(chamber_key) do nothing;

-- ---------------------------------------------------------------------------
-- Shared server-side authorization primitives.
-- ---------------------------------------------------------------------------
create or replace function public.castle_is_sovereign(p_member_id uuid)
returns boolean
language sql stable security definer set search_path=public
as $$
  select exists(
    select 1
    from public.castle_authority_config c
    join public.members m on m.id=c.sovereign_member_id
    where c.id=1 and c.sovereign_member_id=p_member_id
      and m.status='active' and m.is_banned=false
  );
$$;

create or replace function public.castle_has_permission(p_member_id uuid,p_permission text)
returns boolean
language sql stable security definer set search_path=public
as $$
  select exists(
    select 1 from public.members m
    where m.id=p_member_id and m.status='active' and m.is_banned=false
  ) and (
    public.castle_is_sovereign(p_member_id)
    or exists(select 1 from public.member_permissions mp
      where mp.member_id=p_member_id and mp.permission=p_permission
        and mp.granted=true and mp.revoked_at is null
        and (mp.expires_at is null or mp.expires_at>now()))
  );
$$;

create or replace function public.castle_rank_level(p_rank text)
returns integer language sql immutable
as $$
  select case p_rank when 'Commoner' then 0 when 'Baron' then 1
    when 'Viscount' then 2 when 'Count' then 3 when 'Marquis' then 4
    when 'Duke' then 5 when 'King' then 6 when 'Emperor' then 7 else -1 end;
$$;

-- Only the configured sovereign can grant/remove permissions and ranks.
create or replace function public.castle_set_member_permissions(
  p_actor_id uuid,p_target_id uuid,p_permissions text[],p_reason text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  target public.members;
  old_values jsonb;
  new_values jsonb;
  permission_item text;
  event_id bigint;
  decree_id uuid;
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Sovereign authority required'; end if;
  if p_actor_id=p_target_id then raise exception 'Sovereign permissions are inherent and cannot be delegated to self'; end if;
  select * into target from public.members where id=p_target_id for update;
  if not found then raise exception 'Member not found'; end if;
  if p_permissions is null then p_permissions:=array[]::text[]; end if;
  if exists(select 1 from unnest(p_permissions) x
    left join public.castle_permission_catalog c on c.permission_code=x
    where c.permission_code is null) then raise exception 'Unknown permission'; end if;

  select coalesce(jsonb_agg(permission order by permission),'[]'::jsonb)
    into old_values from public.member_permissions
    where member_id=p_target_id and granted=true and revoked_at is null;

  delete from public.member_permissions where member_id=p_target_id
    and permission in (select permission_code from public.castle_permission_catalog);
  insert into public.member_permissions(member_id,permission,granted,metadata,granted_by,granted_by_member_id,updated_at)
  select p_target_id,x,true,jsonb_build_object('reason',left(coalesce(p_reason,''),500)),
    'The Emperor',p_actor_id,now()
  from (select distinct unnest(p_permissions) x) q;

  select coalesce(jsonb_agg(permission order by permission),'[]'::jsonb)
    into new_values from public.member_permissions
    where member_id=p_target_id and granted=true and revoked_at is null;

  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('permissions_changed','MAJOR',p_actor_id,p_target_id,
      jsonb_build_object('previous',old_values,'new',new_values)) returning id into event_id;
  insert into public.imperial_decrees(actor_id,target_id,action,previous_values,new_values,reason,realm_event_id)
    values(p_actor_id,p_target_id,'PERMISSIONS_CHANGED',jsonb_build_object('permissions',old_values),
      jsonb_build_object('permissions',new_values),left(coalesce(p_reason,''),1000),event_id)
    returning id into decree_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,reason,source,decree_id,event_id)
    values(p_actor_id,p_target_id,'PERMISSIONS_CHANGED',jsonb_build_object('permissions',old_values),
      jsonb_build_object('permissions',new_values),left(coalesce(p_reason,''),1000),'api',decree_id,event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_target_id,event_id,'permissions','Castle permissions updated','The Emperor has changed your castle permissions.');
  return jsonb_build_object('memberId',p_target_id,'permissions',new_values,'eventId',event_id,'decreeId',decree_id);
end;
$$;

create or replace function public.castle_assign_rank(
  p_actor_id uuid,p_target_id uuid,p_rank text,p_title_code text,p_reason text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  target public.members;
  profile public.member_world_profiles;
  title_row public.castle_titles;
  cap integer;
  current_count integer;
  event_id bigint;
  decree_id uuid;
  previous jsonb;
  next_values jsonb;
  target_floor smallint;
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Only the Emperor may grant noble rank or title'; end if;
  if p_rank not in ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor') then raise exception 'Invalid rank'; end if;
  select * into target from public.members where id=p_target_id for update;
  if not found then raise exception 'Member not found'; end if;
  if target.status<>'active' or target.is_banned then raise exception 'Inactive or banned members cannot receive a rank'; end if;
  if public.castle_is_sovereign(p_target_id) and (p_rank<>'Emperor' or p_title_code<>'emperor') then raise exception 'The sovereign cannot be demoted or retitled as Empress'; end if;
  if not public.castle_is_sovereign(p_target_id) and p_rank='Emperor' and p_title_code<>'empress' then raise exception 'Only the configured sovereign may hold the Emperor title'; end if;
  if not public.castle_is_sovereign(p_target_id) and p_rank<>'Emperor' and p_title_code='empress' then raise exception 'Empress title must use the Emperor tier'; end if;

  select * into profile from public.member_world_profiles where member_id=p_target_id for update;
  if not found then raise exception 'Member profile not found'; end if;
  select * into title_row from public.castle_titles where title_code=p_title_code and rank_code=p_rank and enabled=true;
  if not found then raise exception 'Title does not match the selected rank'; end if;

  -- Serialize assignments for the same rank/title-gender so concurrent
  -- grants cannot exceed the configured capacity.
  select capacity into cap from public.castle_rank_capacity
    where rank_code=p_rank and title_gender=title_row.title_gender and enabled=true
    for update;
  if not found then raise exception 'Rank capacity is disabled'; end if;
  if cap is not null then
    select count(*) into current_count from public.member_world_profiles
      where rank=p_rank and title_gender=title_row.title_gender and member_id<>p_target_id;
    if current_count>=cap then raise exception 'Rank capacity has been reached'; end if;
  end if;

  target_floor:=case p_rank when 'Emperor' then 3 when 'King' then 2 when 'Duke' then 2
    when 'Marquis' then 2 when 'Count' then 1 when 'Viscount' then 1
    when 'Baron' then 1 else 1 end;
  previous:=jsonb_build_object('rank',profile.rank,'title',profile.title,'titleCode',profile.title_code,'gender',profile.title_gender,'floor',profile.floor_number);
  update public.member_world_profiles set rank=p_rank,title=title_row.display_title,
    title_code=p_title_code,title_gender=title_row.title_gender,floor_number=target_floor,updated_at=now()
    where member_id=p_target_id;
  update public.castle_chambers set floor_number=target_floor,
    theme_tier=case p_rank when 'Emperor' then 'imperial' when 'King' then 'royal'
      when 'Duke' then 'duke' when 'Marquis' then 'marquis' when 'Count' then 'count'
      when 'Viscount' then 'viscount' when 'Baron' then 'baron' else 'common' end,
    rank_requirement=p_rank,updated_at=now()
    where owner_id=p_target_id and chamber_key='member:'||p_target_id::text;
  next_values:=jsonb_build_object('rank',p_rank,'title',title_row.display_title,'titleCode',p_title_code,'gender',title_row.title_gender,'floor',target_floor);

  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('rank_title_granted',case when p_rank in ('King','Emperor') then 'IMPERIAL' else 'MAJOR' end,
      p_actor_id,p_target_id,jsonb_build_object('previous',previous,'new',next_values)) returning id into event_id;
  insert into public.imperial_decrees(actor_id,target_id,action,previous_values,new_values,reason,realm_event_id)
    values(p_actor_id,p_target_id,'RANK_TITLE_GRANTED',previous,next_values,left(coalesce(p_reason,''),1000),event_id)
    returning id into decree_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,reason,source,decree_id,event_id)
    values(p_actor_id,p_target_id,'RANK_TITLE_GRANTED',previous,next_values,left(coalesce(p_reason,''),1000),'api',decree_id,event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_target_id,event_id,'rank','A noble decree has been issued',
      'You are now '||title_row.display_title||'. Your assigned castle floor has been updated.');
  return jsonb_build_object('memberId',p_target_id,'rank',p_rank,'title',title_row.display_title,
    'floor',target_floor,'eventId',event_id,'decreeId',decree_id);
end;
$$;

create or replace function public.castle_can_access_chamber(p_member_id uuid,p_chamber_id uuid)
returns boolean language plpgsql stable security definer set search_path=public as $$
declare
  chamber public.castle_chambers;
  profile public.member_world_profiles;
begin
  -- A chamber owner or invitee loses all access while their Signet is inactive
  -- or banned. Ownership must never bypass member status.
  if not exists(select 1 from public.members
      where id=p_member_id and status='active' and is_banned=false) then
    return false;
  end if;
  select * into chamber from public.castle_chambers where id=p_chamber_id and status='active';
  if not found then return false; end if;
  if chamber.owner_id=p_member_id or public.castle_is_sovereign(p_member_id) then return true; end if;
  select * into profile from public.member_world_profiles where member_id=p_member_id;
  if not found then return false; end if;
  if chamber.rank_requirement is not null
     and public.castle_rank_level(profile.rank)<public.castle_rank_level(chamber.rank_requirement) then return false; end if;
  if chamber.visibility_state='PUBLIC' and chamber.access_policy in ('PUBLIC_READ_ONLY','RANK_AND_INVITED') then return true; end if;
  if exists(select 1 from public.castle_chamber_access a where a.chamber_id=p_chamber_id and a.member_id=p_member_id) then return true; end if;
  if exists(select 1 from public.castle_chamber_invitations i where i.chamber_id=p_chamber_id
      and i.invited_member_id=p_member_id and i.status='accepted'
      and (i.expires_at is null or i.expires_at>now())) then return true; end if;
  return false;
end;
$$;

create or replace function public.castle_set_chamber_visibility(
  p_actor_id uuid,p_chamber_id uuid,p_visibility text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  chamber public.castle_chambers;
  event_id bigint;
begin
  if not exists(select 1 from public.members where id=p_actor_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  if p_visibility not in ('PUBLIC','DISCOVERABLE_LOCKED') then raise exception 'Invalid visibility state'; end if;
  select * into chamber from public.castle_chambers where id=p_chamber_id for update;
  if not found then raise exception 'Chamber not found'; end if;
  if chamber.owner_id<>p_actor_id and not public.castle_has_permission(p_actor_id,'ADMIN_CHAMBERS') then
    raise exception 'Chamber ownership or ADMIN_CHAMBERS permission required';
  end if;
  update public.castle_chambers set visibility_state=p_visibility,updated_at=now() where id=p_chamber_id;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('chamber_visibility_changed','MODERATE',p_actor_id,chamber.owner_id,
      jsonb_build_object('chamberId',p_chamber_id,'from',chamber.visibility_state,'to',p_visibility))
    returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,event_id)
    values(p_actor_id,chamber.owner_id,'CHAMBER_VISIBILITY_CHANGED',
      jsonb_build_object('visibility',chamber.visibility_state),jsonb_build_object('visibility',p_visibility),event_id);
  return jsonb_build_object('chamberId',p_chamber_id,'visibility',p_visibility,'eventId',event_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Protect all new tables. Service role only; browser clients never write these.
-- ---------------------------------------------------------------------------
alter table public.castle_rank_capacity enable row level security;
alter table public.castle_titles enable row level security;
alter table public.castle_authority_config enable row level security;
alter table public.castle_permission_catalog enable row level security;
alter table public.castle_chambers enable row level security;
alter table public.castle_chamber_access enable row level security;
alter table public.castle_chamber_invitations enable row level security;
alter table public.castle_chamber_themes enable row level security;
alter table public.imperial_decrees enable row level security;
alter table public.castle_realm_events enable row level security;
alter table public.castle_notifications enable row level security;
alter table public.castle_audit_log enable row level security;
alter table public.castle_family_links enable row level security;
alter table public.castle_rank_challenges enable row level security;

revoke all on public.castle_rank_capacity,public.castle_titles,public.castle_authority_config,
 public.castle_permission_catalog,public.castle_chambers,public.castle_chamber_access,
 public.castle_chamber_invitations,public.castle_chamber_themes,public.imperial_decrees,
 public.castle_realm_events,public.castle_notifications,public.castle_audit_log,
 public.castle_family_links,public.castle_rank_challenges from anon,authenticated;

grant select on public.castle_rank_capacity,public.castle_titles,public.castle_permission_catalog,
 public.castle_chamber_themes to service_role;
grant all on public.castle_rank_capacity,public.castle_titles,public.castle_authority_config,
 public.castle_permission_catalog,public.castle_chambers,public.castle_chamber_access,
 public.castle_chamber_invitations,public.castle_chamber_themes,public.imperial_decrees,
 public.castle_realm_events,public.castle_notifications,public.castle_audit_log,
 public.castle_family_links,public.castle_rank_challenges to service_role;

revoke all on function public.castle_is_sovereign(uuid) from public,anon,authenticated;
revoke all on function public.castle_has_permission(uuid,text) from public,anon,authenticated;
revoke all on function public.castle_rank_level(text) from public,anon,authenticated;
revoke all on function public.castle_set_member_permissions(uuid,uuid,text[],text) from public,anon,authenticated;
revoke all on function public.castle_assign_rank(uuid,uuid,text,text,text) from public,anon,authenticated;
revoke all on function public.castle_can_access_chamber(uuid,uuid) from public,anon,authenticated;
revoke all on function public.castle_set_chamber_visibility(uuid,uuid,text) from public,anon,authenticated;

grant execute on function public.castle_is_sovereign(uuid) to service_role;
grant execute on function public.castle_has_permission(uuid,text) to service_role;
grant execute on function public.castle_rank_level(text) to service_role;
grant execute on function public.castle_set_member_permissions(uuid,uuid,text[],text) to service_role;
grant execute on function public.castle_assign_rank(uuid,uuid,text,text,text) to service_role;
grant execute on function public.castle_can_access_chamber(uuid,uuid) to service_role;
grant execute on function public.castle_set_chamber_visibility(uuid,uuid,text) to service_role;

commit;



-- ============================================================================
-- SOURCE MIGRATION: supabase/migrations/20261122_castle_authority_runtime.sql
-- ============================================================================

-- NETHERWORLD CASTLE — authority runtime procedures
-- Run after 20261122_castle_authority_system.sql.
-- Adds executable chamber assignment, rank capacity and rank-challenge workflows.

begin;

-- Retain supported non-administrative privileges from the earlier Oracle and Gallery systems.
insert into public.castle_permission_catalog(permission_code,description,permission_group,is_admin_permission,sovereign_only_grant) values
 ('oracle.deep_archive','Access the Oracle deep archive','oracle',false,true),
 ('oracle.memory_vault','Access Oracle memory vault','oracle',false,true),
 ('oracle.vision_chamber','Access Oracle vision chamber','oracle',false,true),
 ('oracle.creation_chamber','Use Oracle creation chamber','oracle',false,true),
 ('contact.priority','Priority correspondence handling','community',false,true),
 ('contact.high_priority','High-priority correspondence handling','community',false,true),
 ('contact.royal_correspondence','Royal correspondence channel','community',false,true),
 ('contact.direct_royal_channel','Direct royal correspondence channel','community',false,true),
 ('gallery.special_download','Download restricted gallery items','gallery',false,true),
 ('gallery.bind_relic','Bind approved gallery relics','gallery',false,true),
 ('archive.forbidden','Access restricted archive records','gallery',false,true)
on conflict(permission_code) do nothing;

create or replace function public.castle_set_member_permissions(
  p_actor_id uuid,p_target_id uuid,p_permissions text[],p_reason text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  old_values jsonb;
  new_values jsonb;
  event_id bigint;
  decree_id uuid;
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Sovereign authority required'; end if;
  if p_actor_id=p_target_id then raise exception 'Sovereign permissions are inherent and cannot be delegated to self'; end if;
  if not exists(select 1 from public.members where id=p_target_id) then raise exception 'Member not found'; end if;
  if not exists(select 1 from public.members where id=p_target_id and status='active' and is_banned=false) then
    raise exception 'Inactive or banned members cannot receive castle permissions';
  end if;
  p_permissions:=coalesce(p_permissions,array[]::text[]);
  if exists(select 1 from unnest(p_permissions) requested(permission)
    left join public.castle_permission_catalog catalog
      on catalog.permission_code=requested.permission
    where catalog.permission_code is null) then raise exception 'Unknown permission'; end if;

  select coalesce(jsonb_agg(permission order by permission),'[]'::jsonb)
    into old_values from public.member_permissions
    where member_id=p_target_id and granted=true and revoked_at is null
      and (expires_at is null or expires_at>now());

  -- Revoke only castle-catalogued permissions and preserve unrelated legacy grants.
  update public.member_permissions
    set granted=false,revoked_at=now(),updated_at=now(),
        metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('revokedReason',left(coalesce(p_reason,''),500))
    where member_id=p_target_id
      and permission in (select permission_code from public.castle_permission_catalog)
      and granted=true and revoked_at is null;

  insert into public.member_permissions(
    member_id,permission,granted,metadata,granted_by,granted_by_member_id,revoked_at,expires_at,updated_at
  )
  select p_target_id,permission,true,jsonb_build_object('reason',left(coalesce(p_reason,''),500)),
    'The Emperor',p_actor_id,null,null,now()
  from (select distinct unnest(p_permissions) permission) selected
  on conflict(member_id,permission) do update set
    granted=true,metadata=excluded.metadata,granted_by=excluded.granted_by,
    granted_by_member_id=excluded.granted_by_member_id,
    revoked_at=null,expires_at=null,updated_at=now();

  select coalesce(jsonb_agg(permission order by permission),'[]'::jsonb)
    into new_values from public.member_permissions
    where member_id=p_target_id and granted=true and revoked_at is null
      and (expires_at is null or expires_at>now());

  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('permissions_changed','MAJOR',p_actor_id,p_target_id,
      jsonb_build_object('previous',old_values,'new',new_values)) returning id into event_id;
  insert into public.imperial_decrees(actor_id,target_id,action,previous_values,new_values,reason,realm_event_id)
    values(p_actor_id,p_target_id,'PERMISSIONS_CHANGED',jsonb_build_object('permissions',old_values),
      jsonb_build_object('permissions',new_values),left(coalesce(p_reason,''),1000),event_id)
    returning id into decree_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,reason,source,decree_id,event_id)
    values(p_actor_id,p_target_id,'PERMISSIONS_CHANGED',jsonb_build_object('permissions',old_values),
      jsonb_build_object('permissions',new_values),left(coalesce(p_reason,''),1000),'api',decree_id,event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_target_id,event_id,'permissions','Castle permissions updated','The Emperor has changed your castle permissions.');
  return jsonb_build_object('memberId',p_target_id,'permissions',new_values,'eventId',event_id,'decreeId',decree_id);
end;
$$;

create table if not exists public.castle_oracle_settings (
  id integer primary key default 1 check(id=1),
  enabled boolean not null default true,
  voice_enabled boolean not null default true,
  max_history integer not null default 12 check(max_history between 4 and 30),
  memory_limit integer not null default 20 check(memory_limit between 4 and 40),
  maintenance_message text not null default 'The Oracle is temporarily veiled.',
  updated_by uuid references public.members(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.castle_oracle_settings(id) values(1) on conflict(id) do nothing;

-- Bring legacy NPC rank constraints into line with the canonical hierarchy.
alter table public.world_npcs drop constraint if exists world_npcs_rank_requirement_check;
update public.world_npcs set rank_requirement='Marquis' where rank_requirement='Marquise';
alter table public.world_npcs add constraint world_npcs_rank_requirement_check
  check (rank_requirement is null or rank_requirement in
    ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor'));

update public.member_world_profiles
set title_gender='female',
    title_code=case lower(coalesce(title,''))
      when 'baroness' then 'baroness'
      when 'viscountess' then 'viscountess'
      when 'countess' then 'countess'
      when 'marquise' then 'marchioness'
      when 'marchioness' then 'marchioness'
      when 'duchess' then 'duchess'
      when 'queen' then 'queen'
      when 'empress' then 'empress'
      else title_code end
where lower(coalesce(title,'')) in ('baroness','viscountess','countess','marquise','marchioness','duchess','queen','empress');

update public.member_world_profiles
set title_code=case rank
  when 'Commoner' then 'commoner' when 'Baron' then 'baron'
  when 'Viscount' then 'viscount' when 'Count' then 'count'
  when 'Marquis' then 'marquis' when 'Duke' then 'duke'
  when 'King' then 'king' when 'Emperor' then 'emperor' end
where title_code is null and title_gender<>'female';

update public.member_world_profiles set floor_number=case
  when rank='Emperor' then 3 when rank in ('King','Duke','Marquis') then 2 else 1 end;

-- The Empress is a ceremonial sovereign-tier title, not the configured owner.
-- Only castle_is_sovereign() grants the Emperor's ultimate authority.
update public.castle_rank_capacity set capacity=1
where rank_code='Emperor' and title_gender='female';

create or replace function public.castle_update_own_chamber(
  p_member_id uuid,p_chamber_name text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  member_row public.members;
  profile public.member_world_profiles;
  clean_name text:=nullif(trim(coalesce(p_chamber_name,'')),'');
  floor_value smallint;
  tier_value text;
  event_id bigint;
  previous_name text;
begin
  if clean_name is null or char_length(clean_name)>60 then raise exception 'Chamber name must contain 1 to 60 characters'; end if;
  select * into member_row from public.members where id=p_member_id for update;
  if not found or member_row.status<>'active' or member_row.is_banned then raise exception 'Active Signet required'; end if;
  if clean_name='Emperor''s Sanctum' and not public.castle_is_sovereign(p_member_id) then
    raise exception 'The Emperor''s Sanctum is reserved for the configured sovereign';
  end if;
  select * into profile from public.member_world_profiles where member_id=p_member_id for update;
  if not found then raise exception 'Member profile not found'; end if;
  previous_name:=profile.chamber;
  floor_value:=case profile.rank when 'Emperor' then 3 when 'King' then 2 when 'Duke' then 2
    when 'Marquis' then 2 else 1 end;
  tier_value:=case profile.rank when 'Emperor' then 'imperial' when 'King' then 'royal'
    when 'Duke' then 'duke' when 'Marquis' then 'marquis' when 'Count' then 'count'
    when 'Viscount' then 'viscount' when 'Baron' then 'baron' else 'common' end;
  update public.member_world_profiles set chamber=clean_name,floor_number=floor_value,updated_at=now()
    where member_id=p_member_id;
  insert into public.castle_chambers(owner_id,chamber_key,display_name,floor_number,theme_tier,
    visibility_state,rank_requirement,access_policy)
  values(p_member_id,'member:'||p_member_id::text,clean_name,floor_value,tier_value,
    'DISCOVERABLE_LOCKED',profile.rank,'OWNER_AND_INVITED')
  on conflict(chamber_key) do update set display_name=excluded.display_name,
    floor_number=excluded.floor_number,theme_tier=excluded.theme_tier,
    rank_requirement=excluded.rank_requirement,updated_at=now();
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('personal_chamber_changed','MINOR',p_member_id,p_member_id,
      jsonb_build_object('previous',previous_name,'new',clean_name,'floor',floor_value,'themeTier',tier_value))
    returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,event_id)
    values(p_member_id,p_member_id,'PERSONAL_CHAMBER_CHANGED',
      jsonb_build_object('chamber',previous_name),jsonb_build_object('chamber',clean_name,'floor',floor_value),event_id);
  return jsonb_build_object('chamber',clean_name,'floor',floor_value,'themeTier',tier_value,'eventId',event_id);
end;
$$;

create or replace function public.castle_assign_member_chamber(
  p_actor_id uuid,p_target_id uuid,p_chamber_name text,p_reason text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  target public.members;
  profile public.member_world_profiles;
  chamber public.castle_chambers;
  clean_name text:=nullif(left(trim(coalesce(p_chamber_name,'')),80),'');
  floor_value smallint;
  tier_value text;
  event_id bigint;
  decree_id uuid;
  previous jsonb;
  next_values jsonb;
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Only the Emperor may assign a member chamber'; end if;
  if clean_name is null then raise exception 'Chamber name is required'; end if;
  select * into target from public.members where id=p_target_id for update;
  if not found then raise exception 'Member not found'; end if;
  if target.status<>'active' or target.is_banned then raise exception 'Inactive or banned members cannot receive a chamber'; end if;
  select * into profile from public.member_world_profiles where member_id=p_target_id for update;
  if not found then raise exception 'Member profile not found'; end if;

  floor_value:=case profile.rank when 'Emperor' then 3 when 'King' then 2
    when 'Duke' then 2 when 'Marquis' then 2 else 1 end;
  tier_value:=case profile.rank when 'Emperor' then 'imperial' when 'King' then 'royal'
    when 'Duke' then 'duke' when 'Marquis' then 'marquis' when 'Count' then 'count'
    when 'Viscount' then 'viscount' when 'Baron' then 'baron' else 'common' end;

  previous:=jsonb_build_object('chamber',profile.chamber);
  update public.member_world_profiles set chamber=clean_name,floor_number=floor_value,updated_at=now()
    where member_id=p_target_id;
  insert into public.castle_chambers(owner_id,chamber_key,display_name,floor_number,theme_tier,
    visibility_state,rank_requirement,access_policy)
  values(p_target_id,'member:'||p_target_id::text,clean_name,floor_value,tier_value,
    'DISCOVERABLE_LOCKED',profile.rank,'OWNER_AND_INVITED')
  on conflict(chamber_key) do update set display_name=excluded.display_name,
    floor_number=excluded.floor_number,theme_tier=excluded.theme_tier,
    rank_requirement=excluded.rank_requirement,updated_at=now()
  returning * into chamber;

  next_values:=jsonb_build_object('chamber',clean_name,'floor',floor_value,'themeTier',tier_value);
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('member_chamber_assigned','MAJOR',p_actor_id,p_target_id,
      jsonb_build_object('previous',previous,'new',next_values)) returning id into event_id;
  insert into public.imperial_decrees(actor_id,target_id,action,previous_values,new_values,reason,realm_event_id)
    values(p_actor_id,p_target_id,'CHAMBER_ASSIGNED',previous,next_values,left(coalesce(p_reason,''),1000),event_id)
    returning id into decree_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,reason,source,decree_id,event_id)
    values(p_actor_id,p_target_id,'CHAMBER_ASSIGNED',previous,next_values,left(coalesce(p_reason,''),1000),'api',decree_id,event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_target_id,event_id,'chamber','Your chamber has been assigned',
      'The Emperor has assigned your chamber to '||clean_name||'.');
  return jsonb_build_object('memberId',p_target_id,'chamberId',chamber.id,'chamber',clean_name,
    'floor',floor_value,'themeTier',tier_value,'eventId',event_id,'decreeId',decree_id);
end;
$$;

create or replace function public.castle_invite_to_chamber(
  p_actor_id uuid,p_chamber_id uuid,p_invited_member_id uuid,p_expires_at timestamptz default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  chamber public.castle_chambers;
  invitation_id uuid;
  event_id bigint;
begin
  if not exists(select 1 from public.members where id=p_actor_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  select * into chamber from public.castle_chambers where id=p_chamber_id and status='active' for update;
  if not found then raise exception 'Chamber not found'; end if;
  if p_invited_member_id=p_actor_id then raise exception 'A member cannot invite their own Signet'; end if;
  if p_expires_at is null then p_expires_at:=now()+interval '30 days'; end if;
  if p_expires_at<=now() or p_expires_at>now()+interval '90 days' then
    raise exception 'Chamber invitations must expire within the next 90 days';
  end if;
  if chamber.invitation_policy='SOVEREIGN' and not public.castle_is_sovereign(p_actor_id) then
    raise exception 'Only the Emperor may invite members to this chamber';
  elsif chamber.invitation_policy='OWNER' and chamber.owner_id<>p_actor_id then
    raise exception 'Only the chamber owner may invite members';
  elsif chamber.invitation_policy='OWNER_OR_ADMIN'
    and chamber.owner_id<>p_actor_id and not public.castle_has_permission(p_actor_id,'ADMIN_CHAMBERS') then
    raise exception 'Chamber ownership or ADMIN_CHAMBERS permission required';
  end if;
  if not exists(select 1 from public.members where id=p_invited_member_id and status='active' and is_banned=false) then
    raise exception 'Invited member is not active';
  end if;
  insert into public.castle_chamber_invitations(chamber_id,invited_member_id,invited_by,status,expires_at)
    values(p_chamber_id,p_invited_member_id,p_actor_id,'pending',p_expires_at)
  on conflict(chamber_id,invited_member_id) do update set invited_by=excluded.invited_by,
    status='pending',expires_at=excluded.expires_at,responded_at=null,created_at=now()
  returning id into invitation_id;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('chamber_invitation_sent','MINOR',p_actor_id,p_invited_member_id,
      jsonb_build_object('chamberId',p_chamber_id,'invitationId',invitation_id)) returning id into event_id;
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_invited_member_id,event_id,'chamber_invitation','A chamber invitation awaits',
      'You have been invited to enter '||chamber.display_name||'.');
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_actor_id,p_invited_member_id,'CHAMBER_INVITATION_SENT',
      jsonb_build_object('chamberId',p_chamber_id,'invitationId',invitation_id),event_id);
  return jsonb_build_object('invitationId',invitation_id,'chamberId',p_chamber_id,'status','pending');
end;
$$;

create or replace function public.castle_respond_chamber_invitation(
  p_member_id uuid,p_invitation_id uuid,p_accept boolean
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  invitation public.castle_chamber_invitations;
  chamber public.castle_chambers;
  event_id bigint;
  next_status text;
begin
  if not exists(select 1 from public.members where id=p_member_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  select * into invitation from public.castle_chamber_invitations
    where id=p_invitation_id and invited_member_id=p_member_id for update;
  if not found then raise exception 'Chamber invitation not found'; end if;
  if invitation.status<>'pending' then raise exception 'Chamber invitation is no longer pending'; end if;
  if invitation.expires_at is not null and invitation.expires_at<=now() then
    update public.castle_chamber_invitations set status='expired',responded_at=now() where id=p_invitation_id;
    return jsonb_build_object('invitationId',p_invitation_id,'chamberId',invitation.chamber_id,'status','expired');
  end if;
  select * into chamber from public.castle_chambers where id=invitation.chamber_id and status='active';
  if not found then raise exception 'Chamber is no longer active'; end if;
  next_status:=case when p_accept then 'accepted' else 'declined' end;
  update public.castle_chamber_invitations set status=next_status,responded_at=now() where id=p_invitation_id;
  if p_accept then
    insert into public.castle_chamber_access(chamber_id,member_id,access_level,granted_by)
      values(invitation.chamber_id,p_member_id,'VISITOR',invitation.invited_by)
    on conflict(chamber_id,member_id) do update set access_level='VISITOR',granted_by=excluded.granted_by;
  end if;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('chamber_invitation_'||next_status,'MINOR',p_member_id,p_member_id,
      jsonb_build_object('chamberId',invitation.chamber_id,'invitationId',p_invitation_id)) returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_member_id,p_member_id,'CHAMBER_INVITATION_'||upper(next_status),
      jsonb_build_object('chamberId',invitation.chamber_id,'invitationId',p_invitation_id),event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(invitation.invited_by,event_id,'chamber_invitation_response','A chamber invitation was answered',
      case when p_accept then 'A member accepted your chamber invitation.' else 'A member declined your chamber invitation.' end);
  return jsonb_build_object('invitationId',p_invitation_id,'chamberId',invitation.chamber_id,'status',next_status);
end;
$$;

update public.castle_chamber_themes set configuration=jsonb_build_object(
  'wallMaterial',jsonb_build_array('dark_stone','aged_plaster'),
  'floorMaterial',jsonb_build_array('grey_flagstone','black_oak'),
  'accent',jsonb_build_array('ash','iron'),
  'furnishing',jsonb_build_array('simple_medieval','candlelit'),
  'banner',jsonb_build_array('plain','house_crest'),
  'lighting',jsonb_build_array('candle','torch')
) where theme_tier='common';
update public.castle_chamber_themes set configuration=jsonb_build_object(
  'wallMaterial',jsonb_build_array('dark_stone','ironstone'),
  'floorMaterial',jsonb_build_array('black_marble','dark_oak'),
  'accent',jsonb_build_array('crimson','forged_iron'),
  'furnishing',jsonb_build_array('baronial','candlelit'),
  'banner',jsonb_build_array('house_crest','baronial'),
  'lighting',jsonb_build_array('candle','torch','wall_sconce')
) where theme_tier='baron';
update public.castle_chamber_themes set configuration=jsonb_build_object(
  'wallMaterial',jsonb_build_array('midnight_stone','dark_marble'),
  'floorMaterial',jsonb_build_array('indigo_marble','black_oak'),
  'accent',jsonb_build_array('midnight_indigo','silver'),
  'furnishing',jsonb_build_array('viscountial','velvet'),
  'banner',jsonb_build_array('house_crest','indigo_standard'),
  'lighting',jsonb_build_array('candle','torch','silver_sconce')
) where theme_tier='viscount';
update public.castle_chamber_themes set configuration=jsonb_build_object(
  'wallMaterial',jsonb_build_array('gothic_stone','smoked_marble'),
  'floorMaterial',jsonb_build_array('burnished_oak','dark_marble'),
  'accent',jsonb_build_array('amethyst','bronze'),
  'furnishing',jsonb_build_array('comital','antique'),
  'banner',jsonb_build_array('house_crest','count_standard'),
  'lighting',jsonb_build_array('candle','torch','chandelier')
) where theme_tier='count';
update public.castle_chamber_themes set configuration=jsonb_build_object(
  'wallMaterial',jsonb_build_array('black_marble','velvet_panel'),
  'floorMaterial',jsonb_build_array('ebony','polished_stone'),
  'accent',jsonb_build_array('crimson_velvet','iron'),
  'furnishing',jsonb_build_array('marquisate','ornate'),
  'banner',jsonb_build_array('house_crest','marquis_standard'),
  'lighting',jsonb_build_array('candle','chandelier','dramatic_torch')
) where theme_tier='marquis';
update public.castle_chamber_themes set configuration=jsonb_build_object(
  'wallMaterial',jsonb_build_array('obsidian','dark_marble'),
  'floorMaterial',jsonb_build_array('black_marble','forged_stone'),
  'accent',jsonb_build_array('amber','forged_bronze'),
  'furnishing',jsonb_build_array('ducal','grand'),
  'banner',jsonb_build_array('house_crest','ducal_standard'),
  'lighting',jsonb_build_array('chandelier','torch','dramatic_torch')
) where theme_tier='duke';
update public.castle_chamber_themes set configuration=jsonb_build_object(
  'wallMaterial',jsonb_build_array('royal_obsidian','black_marble'),
  'floorMaterial',jsonb_build_array('royal_marble','ebony'),
  'accent',jsonb_build_array('royal_gold','ivory'),
  'furnishing',jsonb_build_array('royal','ceremonial'),
  'banner',jsonb_build_array('royal_standard','house_crest'),
  'lighting',jsonb_build_array('grand_chandelier','torch','candle')
) where theme_tier='royal';
update public.castle_chamber_themes set configuration=jsonb_build_object(
  'wallMaterial',jsonb_build_array('imperial_obsidian','black_marble'),
  'floorMaterial',jsonb_build_array('imperial_marble','ebony'),
  'accent',jsonb_build_array('imperial_gold','ivory'),
  'furnishing',jsonb_build_array('imperial','ceremonial'),
  'banner',jsonb_build_array('imperial_standard','house_crest'),
  'lighting',jsonb_build_array('grand_chandelier','imperial_torch','candle')
) where theme_tier='imperial';

create or replace function public.castle_update_chamber_customization(
  p_actor_id uuid,p_chamber_id uuid,p_customization jsonb
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  chamber public.castle_chambers;
  options jsonb;
  key_name text;
  value_text text;
  event_id bigint;
  previous jsonb;
begin
  if not exists(select 1 from public.members where id=p_actor_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  select * into chamber from public.castle_chambers where id=p_chamber_id and status='active' for update;
  if not found then raise exception 'Chamber not found'; end if;
  if not public.castle_can_edit_chamber(p_actor_id,p_chamber_id) then
    raise exception 'Chamber ownership, editor access, or ADMIN_CHAMBERS permission required';
  end if;
  if jsonb_typeof(p_customization)<>'object' or octet_length(p_customization::text)>4000 then
    raise exception 'Chamber customization must be a JSON object under 4 KB';
  end if;
  select configuration into options from public.castle_chamber_themes
    where theme_tier=chamber.theme_tier and enabled=true limit 1;
  if options is null then raise exception 'No customization theme is configured for this chamber tier'; end if;
  for key_name,value_text in select key,value#>>'{}' from jsonb_each(p_customization) loop
    if key_name not in ('wallMaterial','floorMaterial','accent','furnishing','banner','lighting') then
      raise exception 'Unsupported chamber customization field';
    end if;
    if not coalesce((options->key_name) ? value_text,false) then
      raise exception 'This customization is not available at the chamber theme tier';
    end if;
  end loop;
  previous:=chamber.customization;
  update public.castle_chambers set customization=p_customization,updated_at=now() where id=p_chamber_id;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('chamber_customized','MINOR',p_actor_id,chamber.owner_id,
      jsonb_build_object('chamberId',p_chamber_id,'previous',previous,'new',p_customization)) returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,event_id)
    values(p_actor_id,chamber.owner_id,'CHAMBER_CUSTOMIZED',
      jsonb_build_object('customization',previous),jsonb_build_object('customization',p_customization),event_id);
  return jsonb_build_object('chamberId',p_chamber_id,'customization',p_customization,'eventId',event_id);
end;
$$;

create or replace function public.castle_set_chamber_access_level(
  p_actor_id uuid,p_chamber_id uuid,p_target_member_id uuid,p_access_level text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  chamber public.castle_chambers;
  event_id bigint;
begin
  if not exists(select 1 from public.members where id=p_actor_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  if p_access_level not in ('VISITOR','EDITOR','STEWARD') then raise exception 'Invalid chamber access level'; end if;
  select * into chamber from public.castle_chambers where id=p_chamber_id and status='active' for update;
  if not found then raise exception 'Chamber not found'; end if;
  if chamber.owner_id<>p_actor_id and not public.castle_has_permission(p_actor_id,'ADMIN_CHAMBERS') then
    raise exception 'Chamber ownership or ADMIN_CHAMBERS permission required';
  end if;
  if not exists(select 1 from public.members where id=p_target_member_id and status='active' and is_banned=false) then
    raise exception 'Target member is not active';
  end if;
  insert into public.castle_chamber_access(chamber_id,member_id,access_level,granted_by)
    values(p_chamber_id,p_target_member_id,p_access_level,p_actor_id)
  on conflict(chamber_id,member_id) do update set access_level=excluded.access_level,granted_by=excluded.granted_by;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('chamber_access_level_changed','MODERATE',p_actor_id,p_target_member_id,
      jsonb_build_object('chamberId',p_chamber_id,'accessLevel',p_access_level)) returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_actor_id,p_target_member_id,'CHAMBER_ACCESS_LEVEL_CHANGED',
      jsonb_build_object('chamberId',p_chamber_id,'accessLevel',p_access_level),event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_target_member_id,event_id,'chamber_access','Your chamber access was updated',
      'Your chamber access level is now '||p_access_level||'.');
  return jsonb_build_object('chamberId',p_chamber_id,'memberId',p_target_member_id,'accessLevel',p_access_level);
end;
$$;

create or replace function public.castle_can_edit_chamber(p_member_id uuid,p_chamber_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.members m
    where m.id=p_member_id and m.status='active' and m.is_banned=false)
    and (
      exists(select 1 from public.castle_chambers c
        where c.id=p_chamber_id and c.status='active' and
          (c.owner_id=p_member_id or public.castle_has_permission(p_member_id,'ADMIN_CHAMBERS')))
      or exists(select 1 from public.castle_chamber_access a
        where a.chamber_id=p_chamber_id and a.member_id=p_member_id
          and a.access_level in ('EDITOR','STEWARD'))
    );
$$;

create or replace function public.castle_revoke_chamber_access(
  p_actor_id uuid,p_chamber_id uuid,p_target_member_id uuid
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  chamber public.castle_chambers;
  event_id bigint;
begin
  if not exists(select 1 from public.members where id=p_actor_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  select * into chamber from public.castle_chambers where id=p_chamber_id for update;
  if not found then raise exception 'Chamber not found'; end if;
  if chamber.owner_id<>p_actor_id and not public.castle_has_permission(p_actor_id,'ADMIN_CHAMBERS') then
    raise exception 'Chamber ownership or ADMIN_CHAMBERS permission required';
  end if;
  delete from public.castle_chamber_access where chamber_id=p_chamber_id and member_id=p_target_member_id;
  update public.castle_chamber_invitations set status='revoked',responded_at=now()
    where chamber_id=p_chamber_id and invited_member_id=p_target_member_id and status in ('pending','accepted');
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('chamber_access_revoked','MODERATE',p_actor_id,p_target_member_id,
      jsonb_build_object('chamberId',p_chamber_id)) returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_actor_id,p_target_member_id,'CHAMBER_ACCESS_REVOKED',
      jsonb_build_object('chamberId',p_chamber_id),event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_target_member_id,event_id,'chamber_access','Chamber access was revoked',
      'Your access to a castle chamber has been revoked.');
  return jsonb_build_object('chamberId',p_chamber_id,'memberId',p_target_member_id,'revoked',true);
end;
$$;

create or replace function public.castle_update_oracle_settings(
  p_actor_id uuid,p_enabled boolean,p_voice_enabled boolean,
  p_max_history integer,p_memory_limit integer,p_maintenance_message text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  previous_values jsonb;
  next_values jsonb;
  event_id bigint;
begin
  if not public.castle_has_permission(p_actor_id,'ADMIN_ORACLE') then raise exception 'ADMIN_ORACLE permission required'; end if;
  if p_max_history not between 4 and 30 or p_memory_limit not between 4 and 40 then
    raise exception 'Oracle history and memory limits are outside allowed ranges';
  end if;
  if char_length(coalesce(p_maintenance_message,''))>300 then raise exception 'Oracle maintenance message is too long'; end if;
  select jsonb_build_object('enabled',enabled,'voiceEnabled',voice_enabled,
    'maxHistory',max_history,'memoryLimit',memory_limit,'maintenanceMessage',maintenance_message)
    into previous_values from public.castle_oracle_settings where id=1 for update;
  update public.castle_oracle_settings set enabled=p_enabled,voice_enabled=p_voice_enabled,
    max_history=p_max_history,memory_limit=p_memory_limit,
    maintenance_message=coalesce(nullif(trim(p_maintenance_message),''),'The Oracle is temporarily veiled.'),
    updated_by=p_actor_id,updated_at=now() where id=1;
  next_values:=jsonb_build_object('enabled',p_enabled,'voiceEnabled',p_voice_enabled,
    'maxHistory',p_max_history,'memoryLimit',p_memory_limit,
    'maintenanceMessage',coalesce(nullif(trim(p_maintenance_message),''),'The Oracle is temporarily veiled.'));
  insert into public.castle_realm_events(event_type,severity,actor_id,payload)
    values('oracle_settings_changed','MAJOR',p_actor_id,
      jsonb_build_object('previous',previous_values,'new',next_values)) returning id into event_id;
  insert into public.castle_audit_log(actor_id,action,previous_values,new_values,event_id)
    values(p_actor_id,'ORACLE_SETTINGS_CHANGED',previous_values,next_values,event_id);
  return next_values;
end;
$$;

create or replace function public.castle_mark_notifications_read(
  p_member_id uuid,p_notification_id bigint default null
) returns integer language plpgsql security definer set search_path=public as $$
declare
  changed integer;
begin
  if not exists(select 1 from public.members where id=p_member_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  if p_notification_id is null then
    update public.castle_notifications set read_at=now()
      where member_id=p_member_id and read_at is null;
  else
    update public.castle_notifications set read_at=now()
      where member_id=p_member_id and id=p_notification_id and read_at is null;
  end if;
  get diagnostics changed=row_count;
  return changed;
end;
$$;

create or replace function public.castle_request_family_link(
  p_member_id uuid,p_related_member_id uuid,p_relationship text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  link_id uuid;
  event_id bigint;
  relationship_name text:=lower(trim(coalesce(p_relationship,'')));
begin
  if p_member_id=p_related_member_id then raise exception 'A member cannot create a family link to self'; end if;
  if relationship_name not in ('partner','spouse','parent','child','sibling','family','guardian') then
    raise exception 'Invalid family relationship';
  end if;
  if not exists(select 1 from public.members where id=p_member_id and status='active' and is_banned=false)
     or not exists(select 1 from public.members where id=p_related_member_id and status='active' and is_banned=false) then
    raise exception 'Both members must be active';
  end if;
  insert into public.castle_family_links(member_id,related_member_id,relationship,status)
    values(p_member_id,p_related_member_id,relationship_name,'pending')
  on conflict(member_id,related_member_id,relationship) do update
    set status='pending',updated_at=now()
    where public.castle_family_links.status in ('declined','ended')
  returning id into link_id;
  if link_id is null then raise exception 'A pending or accepted family link already exists'; end if;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('family_link_requested','MINOR',p_member_id,p_related_member_id,
      jsonb_build_object('linkId',link_id,'relationship',relationship_name)) returning id into event_id;
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_related_member_id,event_id,'family_link','A family link request awaits',
      'A member has requested a '||relationship_name||' link with you.');
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_member_id,p_related_member_id,'FAMILY_LINK_REQUESTED',
      jsonb_build_object('linkId',link_id,'relationship',relationship_name),event_id);
  return jsonb_build_object('linkId',link_id,'status','pending','relationship',relationship_name);
end;
$$;

create or replace function public.castle_respond_family_link(
  p_member_id uuid,p_link_id uuid,p_accept boolean
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  link_row public.castle_family_links;
  event_id bigint;
  next_status text;
begin
  if not exists(select 1 from public.members where id=p_member_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  select * into link_row from public.castle_family_links
    where id=p_link_id and related_member_id=p_member_id for update;
  if not found then raise exception 'Family link request not found'; end if;
  if link_row.status<>'pending' then raise exception 'Family link request is no longer pending'; end if;
  next_status:=case when p_accept then 'accepted' else 'declined' end;
  update public.castle_family_links set status=next_status,updated_at=now() where id=p_link_id;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('family_link_'||next_status,'MINOR',p_member_id,link_row.member_id,
      jsonb_build_object('linkId',p_link_id,'relationship',link_row.relationship)) returning id into event_id;
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(link_row.member_id,event_id,'family_link','Your family link request was answered',
      case when p_accept then 'Your family link request was accepted.' else 'Your family link request was declined.' end);
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_member_id,link_row.member_id,'FAMILY_LINK_'||upper(next_status),
      jsonb_build_object('linkId',p_link_id,'relationship',link_row.relationship),event_id);
  return jsonb_build_object('linkId',p_link_id,'status',next_status);
end;
$$;

create or replace function public.castle_end_family_link(
  p_member_id uuid,p_link_id uuid
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  link_row public.castle_family_links;
  event_id bigint;
begin
  if not exists(select 1 from public.members where id=p_member_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  select * into link_row from public.castle_family_links
    where id=p_link_id and (member_id=p_member_id or related_member_id=p_member_id) for update;
  if not found then raise exception 'Family link not found'; end if;
  if link_row.status not in ('accepted','pending') then raise exception 'Family link is already closed'; end if;
  update public.castle_family_links set status='ended',updated_at=now() where id=p_link_id;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('family_link_ended','MINOR',p_member_id,
      case when link_row.member_id=p_member_id then link_row.related_member_id else link_row.member_id end,
      jsonb_build_object('linkId',p_link_id,'relationship',link_row.relationship)) returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_member_id,
      case when link_row.member_id=p_member_id then link_row.related_member_id else link_row.member_id end,
      'FAMILY_LINK_ENDED',jsonb_build_object('linkId',p_link_id),event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(case when link_row.member_id=p_member_id then link_row.related_member_id else link_row.member_id end,
      event_id,'family_link','A family link was ended','A member has ended a family or partner link with you.');
  return jsonb_build_object('linkId',p_link_id,'status','ended');
end;
$$;

create or replace function public.castle_update_member_display_name(
  p_actor_id uuid,p_target_id uuid,p_display_name text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  target public.members;
  clean_name text:=nullif(trim(coalesce(p_display_name,'')),'');
  event_id bigint;
begin
  if not public.castle_has_permission(p_actor_id,'ADMIN_USERS') then raise exception 'ADMIN_USERS permission required'; end if;
  if clean_name is null or char_length(clean_name)>60 then raise exception 'Display name must contain 1 to 60 characters'; end if;
  select * into target from public.members where id=p_target_id for update;
  if not found then raise exception 'Member not found'; end if;
  if exists(select 1 from public.castle_authority_config where id=1 and sovereign_member_id=p_target_id)
     and not exists(select 1 from public.castle_authority_config where id=1 and sovereign_member_id=p_actor_id) then
    raise exception 'Delegated administrators cannot alter the configured sovereign account';
  end if;
  update public.members set display_name=clean_name,updated_at=now() where id=p_target_id;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('member_display_name_changed','MINOR',p_actor_id,p_target_id,
      jsonb_build_object('previous',target.display_name,'new',clean_name)) returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,event_id)
    values(p_actor_id,p_target_id,'MEMBER_DISPLAY_NAME_CHANGED',
      jsonb_build_object('displayName',target.display_name),jsonb_build_object('displayName',clean_name),event_id);
  return jsonb_build_object('memberId',p_target_id,'displayName',clean_name,'eventId',event_id);
end;
$$;

create or replace function public.castle_apply_registry_decree(
  p_actor_id uuid,p_target_id uuid,p_rank text,p_title_code text,
  p_chamber_name text,p_permissions text[],p_reason text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  rank_result jsonb;
  chamber_result jsonb;
  permission_result jsonb;
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Only the Emperor may issue a Royal Registry decree'; end if;
  rank_result:=public.castle_assign_rank(p_actor_id,p_target_id,p_rank,p_title_code,p_reason);
  chamber_result:=public.castle_assign_member_chamber(p_actor_id,p_target_id,p_chamber_name,p_reason);
  if p_actor_id=p_target_id then
    select coalesce(jsonb_agg(permission order by permission),'[]'::jsonb) into permission_result
      from public.member_permissions where member_id=p_target_id and granted=true and revoked_at is null;
  else
    permission_result:=public.castle_set_member_permissions(p_actor_id,p_target_id,coalesce(p_permissions,array[]::text[]),p_reason);
  end if;
  return jsonb_build_object('rank',rank_result,'chamber',chamber_result,'permissions',permission_result);
end;
$$;
create or replace function public.castle_set_rank_capacity(
  p_actor_id uuid,p_rank text,p_gender text,p_capacity integer,p_enabled boolean default true
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  current_count integer;
  event_id bigint;
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Only the Emperor may configure rank capacity'; end if;
  if p_rank not in ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor')
     or p_gender not in ('male','female','neutral') then raise exception 'Invalid rank capacity target'; end if;
  if p_capacity is not null and p_capacity<0 then raise exception 'Capacity cannot be negative'; end if;
  if p_rank='Emperor' and p_gender='male' and (p_capacity is distinct from 1 or p_enabled is distinct from true) then
    raise exception 'The Emperor seat is fixed at one active sovereign';
  end if;
  if p_rank='Emperor' and p_gender='neutral' and p_enabled then
    raise exception 'The neutral Emperor title is not assignable';
  end if;
  -- Lock the capacity row so a simultaneous title assignment cannot race
  -- a capacity reduction or disable operation.
  insert into public.castle_rank_capacity(rank_code,title_gender,capacity,enabled,updated_at)
    values(p_rank,p_gender,null,true,now())
    on conflict(rank_code,title_gender) do nothing;
  perform 1 from public.castle_rank_capacity
    where rank_code=p_rank and title_gender=p_gender
    for update;
  select count(*) into current_count from public.member_world_profiles
    where rank=p_rank and title_gender=p_gender;
  if p_capacity is not null and p_capacity<current_count then
    raise exception 'Capacity cannot be lower than the number of current title holders';
  end if;
  insert into public.castle_rank_capacity(rank_code,title_gender,capacity,enabled,updated_at)
    values(p_rank,p_gender,p_capacity,p_enabled,now())
  on conflict(rank_code,title_gender) do update set capacity=excluded.capacity,
    enabled=excluded.enabled,updated_at=now();
  insert into public.castle_realm_events(event_type,severity,actor_id,payload)
    values('rank_capacity_changed','MAJOR',p_actor_id,
      jsonb_build_object('rank',p_rank,'gender',p_gender,'capacity',p_capacity,'enabled',p_enabled))
    returning id into event_id;
  insert into public.castle_audit_log(actor_id,action,new_values,event_id)
    values(p_actor_id,'RANK_CAPACITY_CHANGED',
      jsonb_build_object('rank',p_rank,'gender',p_gender,'capacity',p_capacity,'enabled',p_enabled),event_id);
  return jsonb_build_object('rank',p_rank,'gender',p_gender,'capacity',p_capacity,'enabled',p_enabled);
end;
$$;

create or replace function public.castle_set_rank_challenge_mode(
  p_actor_id uuid,p_mode text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  old_mode text;
  event_id bigint;
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Only the Emperor may change rank challenge policy'; end if;
  if p_mode not in ('OFF','EMPEROR_ONLY','APPROVAL_REQUIRED','AUTOMATIC') then raise exception 'Invalid rank challenge mode'; end if;
  select rank_challenge_mode into old_mode from public.castle_authority_config where id=1 for update;
  update public.castle_authority_config set rank_challenge_mode=p_mode,updated_at=now() where id=1;
  insert into public.castle_realm_events(event_type,severity,actor_id,payload)
    values('rank_challenge_policy_changed','IMPERIAL',p_actor_id,
      jsonb_build_object('previous',old_mode,'new',p_mode)) returning id into event_id;
  insert into public.castle_audit_log(actor_id,action,previous_values,new_values,event_id)
    values(p_actor_id,'RANK_CHALLENGE_POLICY_CHANGED',
      jsonb_build_object('mode',old_mode),jsonb_build_object('mode',p_mode),event_id);
  return jsonb_build_object('rankChallengeMode',p_mode);
end;
$$;

alter table public.castle_rank_challenges
  add column if not exists target_member_id uuid references public.members(id) on delete cascade;
update public.castle_rank_challenges set target_member_id=challenger_id where target_member_id is null;
alter table public.castle_rank_challenges alter column target_member_id set not null;

create or replace function public.castle_submit_rank_challenge(
  p_actor_id uuid,p_target_member_id uuid,p_target_rank text,p_reason text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  profile public.member_world_profiles;
  cfg public.castle_authority_config;
  title_row public.castle_titles;
  sovereign_id uuid;
  challenge_id uuid;
  event_id bigint;
  challenge_status text:='pending';
  rank_result jsonb;
begin
  select * into cfg from public.castle_authority_config where id=1;
  if not found then raise exception 'Castle authority configuration missing'; end if;
  if cfg.rank_challenge_mode='OFF' then raise exception 'Rank challenges are disabled'; end if;
  if cfg.rank_challenge_mode in ('APPROVAL_REQUIRED','AUTOMATIC')
     and not public.castle_is_sovereign(cfg.sovereign_member_id) then
    raise exception 'An active configured Emperor is required for rank challenges';
  end if;
  if p_target_rank not in ('Baron','Viscount','Count','Marquis','Duke','King') then raise exception 'Invalid challenge rank'; end if;
  if not exists(select 1 from public.members where id=p_target_member_id and status='active' and is_banned=false) then raise exception 'Inactive or banned members cannot challenge for rank'; end if;
  select * into profile from public.member_world_profiles where member_id=p_target_member_id for update;
  if not found then raise exception 'Member profile not found'; end if;
  if public.castle_rank_level(p_target_rank)<=public.castle_rank_level(profile.rank) then
    raise exception 'A challenge must target a higher rank';
  end if;

  if cfg.rank_challenge_mode='EMPEROR_ONLY' and not public.castle_is_sovereign(p_actor_id) then
    raise exception 'Only the Emperor may initiate rank challenges in the current policy';
  end if;
  if cfg.rank_challenge_mode in ('APPROVAL_REQUIRED','AUTOMATIC') and p_actor_id<>p_target_member_id then
    raise exception 'Members must submit their own rank challenge';
  end if;

  if cfg.rank_challenge_mode in ('AUTOMATIC','EMPEROR_ONLY') then
    sovereign_id:=cfg.sovereign_member_id;
    if sovereign_id is null then raise exception 'Sovereign authority is not configured'; end if;
    select * into title_row from public.castle_titles
      where rank_code=p_target_rank and title_gender=profile.title_gender and enabled=true limit 1;
    if not found then raise exception 'No title is configured for this rank and title gender'; end if;
    rank_result:=public.castle_assign_rank(sovereign_id,p_target_member_id,p_target_rank,title_row.title_code,
      coalesce(p_reason,'Approved by configured rank challenge policy'));
    challenge_status:='completed';
  end if;

  insert into public.castle_rank_challenges(challenger_id,target_member_id,target_rank,status,reason,
    reviewed_by,reviewed_at)
  values(p_actor_id,p_target_member_id,p_target_rank,challenge_status,left(coalesce(p_reason,''),1000),
    case when challenge_status='completed' then sovereign_id else null end,
    case when challenge_status='completed' then now() else null end)
  returning id into challenge_id;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('rank_challenge_submitted',case when challenge_status='completed' then 'MAJOR' else 'MODERATE' end,
      p_actor_id,p_target_member_id,jsonb_build_object('challengeId',challenge_id,'targetRank',p_target_rank,'status',challenge_status))
    returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_actor_id,p_target_member_id,'RANK_CHALLENGE_SUBMITTED',
      jsonb_build_object('challengeId',challenge_id,'targetRank',p_target_rank,'status',challenge_status),event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_target_member_id,event_id,'rank_challenge','Rank challenge recorded',
      case when challenge_status='completed' then 'Your rank challenge has been completed.' else 'Your rank challenge awaits the Emperor''s review.' end);
  if challenge_status='pending' and cfg.sovereign_member_id is not null then
    insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
      values(cfg.sovereign_member_id,event_id,'rank_challenge_review','A rank challenge awaits review',
        'A member has requested promotion to '||p_target_rank||'. Review it in the Imperial Sanctum.');
  end if;

  return jsonb_build_object('challengeId',challenge_id,'status',challenge_status,
    'targetRank',p_target_rank,'targetMemberId',p_target_member_id,'rankResult',rank_result);
end;
$$;
create or replace function public.castle_review_rank_challenge(
  p_actor_id uuid,p_challenge_id uuid,p_approve boolean,p_reason text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  challenge public.castle_rank_challenges;
  profile public.member_world_profiles;
  title_row public.castle_titles;
  rank_result jsonb;
  event_id bigint;
  next_status text;
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Only the Emperor may review rank challenges'; end if;
  select * into challenge from public.castle_rank_challenges where id=p_challenge_id for update;
  if not found then raise exception 'Rank challenge not found'; end if;
  if challenge.status<>'pending' then raise exception 'Rank challenge is no longer pending'; end if;

  if p_approve then
    select * into profile from public.member_world_profiles where member_id=challenge.target_member_id for update;
    if not found then raise exception 'Challenge target profile not found'; end if;
    if public.castle_rank_level(challenge.target_rank)<=public.castle_rank_level(profile.rank) then raise exception 'Challenge target rank is no longer higher than the member current rank'; end if;
    select * into title_row from public.castle_titles
      where rank_code=challenge.target_rank and title_gender=profile.title_gender and enabled=true limit 1;
    if not found then raise exception 'No title is configured for this rank and title gender'; end if;
    rank_result:=public.castle_assign_rank(p_actor_id,challenge.target_member_id,
      challenge.target_rank,title_row.title_code,coalesce(p_reason,challenge.reason));
    next_status:='completed';
  else
    next_status:='rejected';
  end if;

  update public.castle_rank_challenges set status=next_status,reviewed_by=p_actor_id,
    reviewed_at=now(),reason=coalesce(nullif(left(p_reason,1000),''),reason)
    where id=p_challenge_id;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('rank_challenge_'||next_status,'MAJOR',p_actor_id,challenge.target_member_id,
      jsonb_build_object('challengeId',p_challenge_id,'targetRank',challenge.target_rank,'status',next_status))
    returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_actor_id,challenge.target_member_id,'RANK_CHALLENGE_'||upper(next_status),
      jsonb_build_object('challengeId',p_challenge_id,'targetRank',challenge.target_rank,'status',next_status),event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(challenge.target_member_id,event_id,'rank_challenge','Your rank challenge was reviewed',
      case when p_approve then 'The Emperor approved your rank challenge.' else 'The Emperor declined your rank challenge.' end);
  return jsonb_build_object('challengeId',p_challenge_id,'status',next_status,'rankResult',rank_result);
end;
$$;

-- Prevent application-level edits/deletions of permanent imperial records.
create or replace function public.prevent_castle_ledger_mutation()
returns trigger language plpgsql set search_path=public as $$
begin
  raise exception 'Imperial decrees, realm events and audit records are immutable';
end;
$$;
drop trigger if exists castle_audit_immutable on public.castle_audit_log;
create trigger castle_audit_immutable before update or delete on public.castle_audit_log
  for each row execute function public.prevent_castle_ledger_mutation();
drop trigger if exists imperial_decrees_immutable on public.imperial_decrees;
create trigger imperial_decrees_immutable before update or delete on public.imperial_decrees
  for each row execute function public.prevent_castle_ledger_mutation();
drop trigger if exists castle_events_immutable on public.castle_realm_events;
create trigger castle_events_immutable before update or delete on public.castle_realm_events
  for each row execute function public.prevent_castle_ledger_mutation();

alter table public.castle_oracle_settings enable row level security;
revoke all on public.castle_oracle_settings from anon,authenticated;
grant all on public.castle_oracle_settings to service_role;

revoke all on function public.castle_update_chamber_customization(uuid,uuid,jsonb) from public,anon,authenticated;
revoke all on function public.castle_set_chamber_access_level(uuid,uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.castle_can_edit_chamber(uuid,uuid) from public,anon,authenticated;
revoke all on function public.castle_invite_to_chamber(uuid,uuid,uuid,timestamptz) from public,anon,authenticated;
revoke all on function public.castle_respond_chamber_invitation(uuid,uuid,boolean) from public,anon,authenticated;
revoke all on function public.castle_revoke_chamber_access(uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function public.castle_mark_notifications_read(uuid,bigint) from public,anon,authenticated;
revoke all on function public.castle_request_family_link(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.castle_respond_family_link(uuid,uuid,boolean) from public,anon,authenticated;
revoke all on function public.castle_end_family_link(uuid,uuid) from public,anon,authenticated;
revoke all on function public.castle_update_oracle_settings(uuid,boolean,boolean,integer,integer,text) from public,anon,authenticated;
revoke all on function public.castle_update_member_display_name(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.castle_update_own_chamber(uuid,text) from public,anon,authenticated;
revoke all on function public.castle_assign_member_chamber(uuid,uuid,text,text) from public,anon,authenticated;
revoke all on function public.castle_apply_registry_decree(uuid,uuid,text,text,text,text[],text) from public,anon,authenticated;
revoke all on function public.castle_set_rank_capacity(uuid,text,text,integer,boolean) from public,anon,authenticated;
revoke all on function public.castle_set_rank_challenge_mode(uuid,text) from public,anon,authenticated;
revoke all on function public.castle_submit_rank_challenge(uuid,uuid,text,text) from public,anon,authenticated;
revoke all on function public.castle_review_rank_challenge(uuid,uuid,boolean,text) from public,anon,authenticated;

grant execute on function public.castle_update_chamber_customization(uuid,uuid,jsonb) to service_role;
grant execute on function public.castle_set_chamber_access_level(uuid,uuid,uuid,text) to service_role;
grant execute on function public.castle_can_edit_chamber(uuid,uuid) to service_role;
grant execute on function public.castle_invite_to_chamber(uuid,uuid,uuid,timestamptz) to service_role;
grant execute on function public.castle_respond_chamber_invitation(uuid,uuid,boolean) to service_role;
grant execute on function public.castle_revoke_chamber_access(uuid,uuid,uuid) to service_role;
grant execute on function public.castle_mark_notifications_read(uuid,bigint) to service_role;
grant execute on function public.castle_request_family_link(uuid,uuid,text) to service_role;
grant execute on function public.castle_respond_family_link(uuid,uuid,boolean) to service_role;
grant execute on function public.castle_end_family_link(uuid,uuid) to service_role;
grant execute on function public.castle_update_oracle_settings(uuid,boolean,boolean,integer,integer,text) to service_role;
grant execute on function public.castle_update_member_display_name(uuid,uuid,text) to service_role;
grant execute on function public.castle_update_own_chamber(uuid,text) to service_role;
grant execute on function public.castle_assign_member_chamber(uuid,uuid,text,text) to service_role;
grant execute on function public.castle_apply_registry_decree(uuid,uuid,text,text,text,text[],text) to service_role;
grant execute on function public.castle_set_rank_capacity(uuid,text,text,integer,boolean) to service_role;
grant execute on function public.castle_set_rank_challenge_mode(uuid,text) to service_role;
grant execute on function public.castle_submit_rank_challenge(uuid,uuid,text,text) to service_role;
grant execute on function public.castle_review_rank_challenge(uuid,uuid,boolean,text) to service_role;


-- Bind the single founder Signet as Emperor in one audited transaction.
create or replace function public.castle_bind_sovereign(
  p_member_id uuid,
  p_signet text
) returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  member_row public.members;
  profile public.member_world_profiles;
  cfg public.castle_authority_config;
  chamber_id uuid;
  event_id bigint;
  decree_id uuid;
  previous_values jsonb;
  chamber_name text;
  capacity_value integer;
  capacity_enabled boolean;
begin
  if p_member_id is null or nullif(trim(coalesce(p_signet,'')),'') is null then
    raise exception 'Founder Signet and member id are required';
  end if;

  select * into cfg from public.castle_authority_config where id=1 for update;
  if not found then raise exception 'Castle authority configuration is missing'; end if;
  if cfg.sovereign_member_id is not null and cfg.sovereign_member_id<>p_member_id then
    raise exception 'A different founder Signet is already bound as Emperor';
  end if;

  select * into member_row from public.members where id=p_member_id for update;
  if not found or member_row.status<>'active' or member_row.is_banned then
    raise exception 'Founder Signet must belong to an active member';
  end if;
  if member_row.signet<>p_signet then
    raise exception 'The supplied founder Signet does not match this member';
  end if;

  select * into profile from public.member_world_profiles where member_id=p_member_id for update;
  if not found then
    insert into public.member_world_profiles(
      member_id,rank,chamber,title,title_gender,title_code,floor_number
    ) values(p_member_id,'Commoner','Imperial Chamber','Commoner','neutral','commoner',1)
    returning * into profile;
  end if;

  if exists(select 1 from public.member_world_profiles
      where rank='Emperor' and member_id<>p_member_id) then
    raise exception 'Another legacy Emperor record remains; resolve it before binding the founder';
  end if;

  select capacity,enabled into capacity_value,capacity_enabled
    from public.castle_rank_capacity
    where rank_code='Emperor' and title_gender='male'
    for update;
  if not found or not capacity_enabled or coalesce(capacity_value,0)<1 then
    raise exception 'The male Emperor title capacity must be enabled with capacity one';
  end if;

  previous_values:=jsonb_build_object(
    'rank',profile.rank,'title',profile.title,'titleCode',profile.title_code,
    'floor',profile.floor_number,'chamber',profile.chamber
  );
  chamber_name:=coalesce(nullif(trim(profile.chamber),''),'Imperial Chamber');
  if chamber_name='Unchosen Chamber' then chamber_name:='Imperial Chamber'; end if;

  update public.member_world_profiles
    set rank='Emperor',title='Emperor',title_code='emperor',
        title_gender='male',floor_number=3,chamber=chamber_name,updated_at=now()
    where member_id=p_member_id;

  update public.castle_authority_config
    set sovereign_member_id=p_member_id,updated_at=now()
    where id=1;

  insert into public.castle_chambers(
    owner_id,chamber_key,display_name,floor_number,theme_tier,
    visibility_state,rank_requirement,access_policy,invitation_policy,status
  ) values(
    p_member_id,'member:'||p_member_id::text,chamber_name,3,'imperial',
    'DISCOVERABLE_LOCKED','Emperor','OWNER_AND_INVITED','SOVEREIGN','active'
  )
  on conflict(chamber_key) do update set
    display_name=excluded.display_name,floor_number=3,theme_tier='imperial',
    rank_requirement='Emperor',access_policy='OWNER_AND_INVITED',
    invitation_policy='SOVEREIGN',status='active',updated_at=now()
  where public.castle_chambers.owner_id=p_member_id
  returning id into chamber_id;
  if chamber_id is null then raise exception 'The founder chamber key is already owned by another member'; end if;

  insert into public.member_permissions(
    member_id,permission,granted,metadata,granted_by,granted_by_member_id,
    revoked_at,expires_at,updated_at
  ) values(
    p_member_id,'chamber.imperial',true,
    jsonb_build_object('reason','Founder Signet bootstrap'),
    'system',p_member_id,null,null,now()
  )
  on conflict(member_id,permission) do update set
    granted=true,metadata=excluded.metadata,granted_by='system',
    granted_by_member_id=p_member_id,revoked_at=null,expires_at=null,updated_at=now();

  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('sovereign_signet_bound','IMPERIAL',p_member_id,p_member_id,
      jsonb_build_object('signet',p_signet,'previous',previous_values,
        'new',jsonb_build_object('rank','Emperor','title','Emperor','floor',3,'chamber',chamber_name)))
    returning id into event_id;
  insert into public.imperial_decrees(
    actor_id,target_id,action,previous_values,new_values,reason,realm_event_id
  ) values(
    p_member_id,p_member_id,'SOVEREIGN_SIGNET_BOUND',previous_values,
    jsonb_build_object('rank','Emperor','title','Emperor','floor',3,'chamber',chamber_name),
    'Founder Signet bootstrap',event_id
  ) returning id into decree_id;
  insert into public.castle_audit_log(
    actor_id,target_id,action,previous_values,new_values,reason,source,decree_id,event_id
  ) values(
    p_member_id,p_member_id,'SOVEREIGN_SIGNET_BOUND',previous_values,
    jsonb_build_object('rank','Emperor','title','Emperor','floor',3,'chamber',chamber_name),
    'Founder Signet bootstrap','system',decree_id,event_id
  );
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_member_id,event_id,'sovereign','Your Founder Signet is bound',
      'Your Signet is now recognized as the sole Emperor of the Netherworld Castle.');

  return jsonb_build_object(
    'memberId',p_member_id,'chamberId',chamber_id,'rank','Emperor',
    'title','Emperor','floor',3,'sovereign',true,'eventId',event_id,'decreeId',decree_id
  );
end;
$$;

revoke all on function public.castle_bind_sovereign(uuid,text) from public,anon,authenticated;
grant execute on function public.castle_bind_sovereign(uuid,text) to service_role;

-- Promote important imperial events into the castle-wide announcement feed.
-- Sensitive moderation and permission changes remain private; only the
-- explicit public-decree event types are broadcast to the realm.
create or replace function public.broadcast_castle_realm_event()
returns trigger
language plpgsql
security definer
set search_path=public
as $$
declare
  announcement text;
begin
  announcement:=case
    when new.event_type='rank_title_granted' then
      'A noble title has been granted: '||coalesce(new.payload->'new'->>'title',new.payload->'new'->>'rank','a new rank')||'.'
    when new.event_type='member_chamber_assigned' then
      'An Imperial chamber assignment has been proclaimed.'
    when new.event_type='rank_challenge_rejected' then
      'A rank challenge has been reviewed by the Emperor.'
    when new.event_type='rank_challenge_policy_changed' then
      'The Emperor has changed the rank challenge policy to '||coalesce(new.payload->>'new','a new policy')||'.'
    when new.event_type='rank_capacity_changed' then
      'The Emperor has revised noble title capacity.'
    when new.event_type='sovereign_signet_bound' then
      'The Founder Signet has been bound as the sole Emperor of the Netherworld Castle.'
    else null
  end;

  if announcement is null then return new; end if;

  insert into public.world_broadcast_events(
    event_key,location,message,voice_line,audience,payload,broadcast_id
  ) values(
    'castle-event-'||new.id::text,'castle',announcement,announcement,'all',
    jsonb_build_object(
      'type','imperial_event','realmEventId',new.id,
      'eventType',new.event_type,'severity',new.severity,
      'targetId',new.target_id
    ),null
  );

  insert into public.castle_notifications(
    member_id,event_id,notification_type,title,message
  )
  select m.id,new.id,'realm_event','An Imperial decree has been proclaimed',announcement
  from public.members m
  where m.status='active' and m.is_banned=false
    and (new.actor_id is null or m.id<>new.actor_id)
    and (new.target_id is null or m.id<>new.target_id);

  return new;
end;
$$;

drop trigger if exists castle_realm_event_broadcast on public.castle_realm_events;
create trigger castle_realm_event_broadcast
after insert on public.castle_realm_events
for each row execute function public.broadcast_castle_realm_event();

revoke all on function public.broadcast_castle_realm_event() from public,anon,authenticated;
grant execute on function public.broadcast_castle_realm_event() to service_role;

-- Publish an in-app decree atomically. Telegram is an optional relay and is
-- deliberately kept outside this transaction so a missing bot never blocks
-- the castle announcement system.
create or replace function public.castle_publish_broadcast(
  p_actor_id uuid,
  p_message text
) returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  broadcast_id bigint;
  event_id bigint;
  notification_count integer:=0;
  clean_message text:=left(trim(coalesce(p_message,'')),4000);
begin
  if p_actor_id is null or not public.castle_has_permission(p_actor_id,'ADMIN_BROADCAST') then
    raise exception 'ADMIN_BROADCAST permission required';
  end if;
  if not exists(select 1 from public.members where id=p_actor_id and status='active' and is_banned=false) then
    raise exception 'An active castle administrator is required';
  end if;
  if clean_message='' then raise exception 'Broadcast message is empty'; end if;

  insert into public.broadcasts(message,created_by,status)
    values(clean_message,p_actor_id::text,'published')
    returning id into broadcast_id;

  insert into public.castle_realm_events(event_type,severity,actor_id,payload)
    values('realm_broadcast','MAJOR',p_actor_id,
      jsonb_build_object('message',clean_message,'broadcastId',broadcast_id))
    returning id into event_id;

  insert into public.world_broadcast_events(
    event_key,location,message,voice_line,audience,payload,broadcast_id
  ) values(
    'imperial-decree-'||broadcast_id::text,'castle',clean_message,clean_message,'all',
    jsonb_build_object('type','imperial_decree','actorId',p_actor_id),broadcast_id::text
  );

  insert into public.castle_audit_log(
    actor_id,action,new_values,source,event_id
  ) values(
    p_actor_id,'REALM_BROADCAST_PUBLISHED',
    jsonb_build_object('message',clean_message,'broadcastId',broadcast_id),
    'api',event_id
  );

  insert into public.castle_notifications(
    member_id,event_id,notification_type,title,message
  )
  select id,event_id,'broadcast','A Realm-wide decree has been proclaimed',clean_message
  from public.members
  where status='active' and is_banned=false;
  get diagnostics notification_count=row_count;

  return jsonb_build_object(
    'broadcastId',broadcast_id,'eventId',event_id,
    'notificationCount',notification_count,'published',true
  );
end;
$$;

revoke all on function public.castle_publish_broadcast(uuid,text) from public,anon,authenticated;
grant execute on function public.castle_publish_broadcast(uuid,text) to service_role;


-- Protect the configured Emperor account from delegated moderation actions.
-- The moderation API is permission-gated, but this database guard also blocks
-- direct service-role misuse and future route regressions.
create or replace function public.moderate_member(
  p_member_id uuid,
  p_action text,
  p_reason text default null,
  p_effects jsonb default null
)
returns public.members
language plpgsql
security definer
set search_path=public
as $$
declare
  result public.members;
  normalized_action text:=lower(trim(coalesce(p_action,'')));
  normalized_reason text:=nullif(left(coalesce(p_reason,''),1000),'');
begin
  if exists(select 1 from public.castle_authority_config
      where id=1 and sovereign_member_id=p_member_id) then
    raise exception 'The configured sovereign account is protected from moderation';
  end if;
  if normalized_action not in ('flag','unflag','ban','unban','activate','deactivate','effect','note') then
    raise exception 'Invalid moderation action';
  end if;
  update public.members
  set
    is_flagged=case when normalized_action='flag' then true when normalized_action='unflag' then false else is_flagged end,
    is_banned=case when normalized_action='ban' then true when normalized_action='unban' then false else is_banned end,
    status=case when normalized_action='activate' then 'active' when normalized_action='deactivate' then 'inactive' else status end,
    effects=case when normalized_action='effect' then coalesce(p_effects,'{}'::jsonb) else effects end,
    notes=case when normalized_action='note' then normalized_reason else notes end,
    updated_at=now()
  where id=p_member_id
  returning * into result;
  if not found then return null; end if;
  insert into public.moderation_actions(member_id,action,reason)
    values(p_member_id,normalized_action,normalized_reason);
  return result;
end;
$$;

revoke all on function public.moderate_member(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.moderate_member(uuid,text,text,jsonb) to service_role;

commit;



-- ============================================================================
-- SOURCE MIGRATION: supabase/migrations/20261123_castle_staff_security.sql
-- ============================================================================

-- Netherworld Castle: harden server-side household interactions.
-- Apply after 20261121_castle_only_refactor.sql and the 20261122 authority migrations.
-- This replaces the first-pass NPC rank/permission checks with the shared
-- castle authorization primitives, including permission expiry and revocation.

begin;

create or replace function public.resolve_castle_staff_interaction(
  p_member_id uuid,
  p_location text,
  p_npc_id uuid,
  p_interaction text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  npc public.world_npcs;
  profile public.member_world_profiles;
  v_role text;
  v_destination text;
  v_directions text;
  v_message text;
  member_active boolean;
begin
  if p_member_id is null or p_npc_id is null then
    raise exception 'A valid member and staff member are required';
  end if;

  if p_location not in (
    'castle_gate','grand_hall','oracle_walkway','envoy_walkway',
    'community_hall','gallery_wing','chamber_of_souls','imperial_sanctum'
  ) then
    raise exception 'Invalid castle location';
  end if;

  if p_interaction not in ('talk','help','navigate') then
    raise exception 'Only conversation, assistance, and castle directions are available';
  end if;

  select exists (
    select 1 from public.members
    where id = p_member_id and status = 'active' and is_banned = false
  ) into member_active;
  if not member_active then
    raise exception 'Member not active';
  end if;

  select * into profile
  from public.member_world_profiles
  where member_id = p_member_id;
  if not found then
    raise exception 'Member profile not found';
  end if;

  select * into npc
  from public.world_npcs
  where id = p_npc_id
    and location = p_location
    and active = true
  for update;
  if not found then
    raise exception 'Castle staff member not found';
  end if;

  if not coalesce(p_interaction = any(npc.available_actions), false) then
    raise exception 'This staff member does not provide that service';
  end if;

  if npc.rank_requirement is not null
     and public.castle_rank_level(profile.rank) < public.castle_rank_level(npc.rank_requirement) then
    raise exception 'This staff member serves a restricted chamber';
  end if;

  if npc.required_permission is not null
     and not public.castle_has_permission(p_member_id, npc.required_permission) then
    raise exception 'Permission required';
  end if;

  v_role := coalesce(npc.metadata->>'role', 'castle_staff');
  v_destination := nullif(npc.metadata->>'destination', '');
  v_directions := nullif(npc.metadata->>'directions', '');

  if p_interaction = 'talk' then
    v_message := npc.name || ' offers a respectful greeting.';
  elsif p_interaction = 'help' then
    v_message := npc.name || ' is ready to assist with duties appropriate to the role of ' ||
      replace(v_role, '_', ' ') || '.';
  else
    if v_destination is null or v_directions is null then
      v_message := npc.name || ' can provide directions within the castle, but has no further route recorded.';
    else
      v_message := npc.name || ' can direct visitors to ' || v_destination || '. ' || v_directions;
    end if;
  end if;

  insert into public.world_interactions(member_id, npc_id, location, interaction, outcome)
  values (
    p_member_id, p_npc_id, p_location, p_interaction,
    jsonb_build_object(
      'message', v_message,
      'role', v_role,
      'destination', v_destination,
      'visitorRank', profile.rank,
      'visitorTitle', profile.title
    )
  );

  return jsonb_build_object(
    'message', v_message,
    'npcName', npc.name,
    'role', v_role,
    'location', p_location,
    'destination', v_destination,
    'directions', v_directions,
    'visitorRank', profile.rank,
    'visitorTitle', profile.title
  );
end;
$$;

revoke all on function public.resolve_castle_staff_interaction(uuid,text,uuid,text)
  from public, anon, authenticated;
grant execute on function public.resolve_castle_staff_interaction(uuid,text,uuid,text)
  to service_role;

commit;



-- ============================================================================
-- SOURCE MIGRATION: supabase/migrations/20261124_castle_configuration_audit.sql
-- ============================================================================

-- Castle configuration changes are permission-checked and ledgered atomically.
-- Apply after 20261122_castle_authority_runtime.sql and 20261123_castle_staff_security.sql.

begin;

create or replace function public.castle_update_realm_config(
  p_actor_id uuid,
  p_changes jsonb,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  config_row public.realm_config;
  previous_state jsonb;
  new_state jsonb;
  event_ref bigint;
  decree_ref uuid;
  sovereign boolean;
  has_gallery_change boolean;
  has_system_change boolean;
  reason_text text;
begin
  if p_actor_id is null or p_changes is null or jsonb_typeof(p_changes)<>'object'
     or p_changes='{}'::jsonb then
    raise exception 'A valid actor and non-empty configuration object are required';
  end if;

  if exists (
    select 1 from jsonb_object_keys(p_changes) as supplied(key)
    where supplied.key not in ('hallOfFame','galleryPortalClips','featuredCollections','specialEffects','timeCycleEnabled')
  ) then
    raise exception 'The configuration contains an unsupported field';
  end if;

  has_gallery_change := p_changes ?| array['hallOfFame','galleryPortalClips','featuredCollections'];
  has_system_change := p_changes ?| array['specialEffects','timeCycleEnabled'];
  sovereign := public.castle_is_sovereign(p_actor_id);

  if not sovereign then
    if has_gallery_change and not public.castle_has_permission(p_actor_id,'ADMIN_GALLERY') then
      raise exception 'ADMIN_GALLERY permission required';
    end if;
    if has_system_change and not public.castle_has_permission(p_actor_id,'ADMIN_SYSTEM') then
      raise exception 'ADMIN_SYSTEM permission required';
    end if;
  end if;

  if p_changes ? 'hallOfFame' and jsonb_typeof(p_changes->'hallOfFame')<>'array' then
    raise exception 'Hall of Fame configuration must be an array';
  end if;
  if p_changes ? 'galleryPortalClips' and jsonb_typeof(p_changes->'galleryPortalClips')<>'array' then
    raise exception 'Gallery portal clips configuration must be an array';
  end if;
  if p_changes ? 'featuredCollections' and jsonb_typeof(p_changes->'featuredCollections')<>'array' then
    raise exception 'Featured collections configuration must be an array';
  end if;
  if p_changes ? 'specialEffects' then
    if jsonb_typeof(p_changes->'specialEffects')<>'object'
       or coalesce(p_changes->'specialEffects'->>'active','none') not in ('none','blood','ash','oracle') then
      raise exception 'Invalid castle atmosphere effect';
    end if;
  end if;
  if p_changes ? 'timeCycleEnabled' and jsonb_typeof(p_changes->'timeCycleEnabled')<>'boolean' then
    raise exception 'Time cycle setting must be boolean';
  end if;

  select * into config_row
  from public.realm_config
  where id=1
  for update;
  if not found then
    raise exception 'Castle configuration record is missing';
  end if;

  previous_state := to_jsonb(config_row);
  reason_text := nullif(left(trim(coalesce(p_reason,'')),500),'');
  update public.realm_config
  set hall_of_fame = case when p_changes ? 'hallOfFame' then p_changes->'hallOfFame' else hall_of_fame end,
      gallery_portal_clips = case when p_changes ? 'galleryPortalClips' then p_changes->'galleryPortalClips' else gallery_portal_clips end,
      featured_collections = case when p_changes ? 'featuredCollections' then p_changes->'featuredCollections' else featured_collections end,
      special_effects = case when p_changes ? 'specialEffects' then p_changes->'specialEffects' else special_effects end,
      time_cycle_enabled = case when p_changes ? 'timeCycleEnabled' then (p_changes->>'timeCycleEnabled')::boolean else time_cycle_enabled end,
      updated_at = now()
  where id=1
  returning to_jsonb(realm_config.*) into new_state;

  insert into public.castle_realm_events(event_type,severity,actor_id,payload)
  values (
    'realm_configuration_changed','MAJOR',p_actor_id,
    jsonb_build_object('previous',previous_state,'new',new_state,'reason',reason_text)
  )
  returning id into event_ref;

  if sovereign then
    insert into public.imperial_decrees(actor_id,action,previous_values,new_values,reason,realm_event_id)
    values (p_actor_id,'REALM_CONFIGURATION_CHANGED',previous_state,new_state,reason_text,event_ref)
    returning id into decree_ref;
  end if;

  insert into public.castle_audit_log(
    actor_id,action,previous_values,new_values,reason,source,decree_id,event_id
  ) values (
    p_actor_id,'REALM_CONFIGURATION_CHANGED',previous_state,new_state,reason_text,'api',decree_ref,event_ref
  );

  return jsonb_build_object(
    'config',new_state,
    'eventId',event_ref,
    'decreeId',decree_ref
  );
end;
$$;

revoke all on function public.castle_update_realm_config(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.castle_update_realm_config(uuid,jsonb,text) to service_role;

commit;



-- ============================================================================
-- SOURCE MIGRATION: supabase/migrations/20261125_personal_chamber_basement.sql
-- ============================================================================

-- Personal Chambers of Souls always reside in the Basement (B1).
-- Rank floor remains separate metadata for the member's noble standing.
-- Invited guests are not blocked by the owner's rank; access lists and invitations
-- are the authority for private personal chambers.

begin;

update public.castle_chambers
set floor_number=0,rank_requirement=null,updated_at=now()
where chamber_key like 'member:%';

create or replace function public.castle_assign_rank(
  p_actor_id uuid,p_target_id uuid,p_rank text,p_title_code text,p_reason text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  target public.members;
  profile public.member_world_profiles;
  title_row public.castle_titles;
  cap integer;
  current_count integer;
  event_id bigint;
  decree_id uuid;
  chamber_id uuid;
  previous jsonb;
  next_values jsonb;
  target_floor smallint;
  tier_value text;
  chamber_name text;
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Only the Emperor may grant noble rank or title'; end if;
  if p_rank not in ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor') then raise exception 'Invalid rank'; end if;
  select * into target from public.members where id=p_target_id for update;
  if not found then raise exception 'Member not found'; end if;
  if target.status<>'active' or target.is_banned then raise exception 'Inactive or banned members cannot receive a rank'; end if;
  if public.castle_is_sovereign(p_target_id) and (p_rank<>'Emperor' or p_title_code<>'emperor') then raise exception 'The sovereign cannot be demoted or retitled as Empress'; end if;
  if not public.castle_is_sovereign(p_target_id) and p_rank='Emperor' and p_title_code<>'empress' then raise exception 'Only the configured sovereign may hold the Emperor title'; end if;
  if not public.castle_is_sovereign(p_target_id) and p_rank<>'Emperor' and p_title_code='empress' then raise exception 'Empress title must use the Emperor tier'; end if;

  select * into profile from public.member_world_profiles where member_id=p_target_id for update;
  if not found then raise exception 'Member profile not found'; end if;
  select * into title_row from public.castle_titles where title_code=p_title_code and rank_code=p_rank and enabled=true;
  if not found then raise exception 'Title does not match the selected rank'; end if;

  -- Serialize assignments for the same rank/title-gender so concurrent grants
  -- cannot exceed the configured capacity.
  select capacity into cap from public.castle_rank_capacity
    where rank_code=p_rank and title_gender=title_row.title_gender and enabled=true
    for update;
  if not found then raise exception 'Rank capacity is disabled'; end if;
  if cap is not null then
    select count(*) into current_count from public.member_world_profiles
      where rank=p_rank and title_gender=title_row.title_gender and member_id<>p_target_id;
    if current_count>=cap then raise exception 'Rank capacity has been reached'; end if;
  end if;

  target_floor:=case p_rank when 'Emperor' then 3 when 'King' then 2 when 'Duke' then 2
    when 'Marquis' then 2 when 'Count' then 1 when 'Viscount' then 1
    when 'Baron' then 1 else 1 end;
  tier_value:=case p_rank when 'Emperor' then 'imperial' when 'King' then 'royal'
    when 'Duke' then 'duke' when 'Marquis' then 'marquis' when 'Count' then 'count'
    when 'Viscount' then 'viscount' when 'Baron' then 'baron' else 'common' end;
  previous:=jsonb_build_object('rank',profile.rank,'title',profile.title,'titleCode',profile.title_code,
    'gender',profile.title_gender,'rankFloor',profile.floor_number,'personalChamberFloor',0);
  update public.member_world_profiles set rank=p_rank,title=title_row.display_title,
    title_code=p_title_code,title_gender=title_row.title_gender,floor_number=target_floor,updated_at=now()
    where member_id=p_target_id;

  chamber_name:=coalesce(nullif(trim(profile.chamber),''),'Chamber of Souls');
  insert into public.castle_chambers(owner_id,chamber_key,display_name,floor_number,theme_tier,
    visibility_state,rank_requirement,access_policy)
  values(p_target_id,'member:'||p_target_id::text,chamber_name,0,tier_value,
    'DISCOVERABLE_LOCKED',null,'OWNER_AND_INVITED')
  on conflict(chamber_key) do update set
    floor_number=0,theme_tier=excluded.theme_tier,rank_requirement=null,updated_at=now()
  where public.castle_chambers.owner_id=p_target_id
  returning id into chamber_id;
  if chamber_id is null then raise exception 'The personal chamber key is already owned by another member'; end if;

  next_values:=jsonb_build_object('rank',p_rank,'title',title_row.display_title,'titleCode',p_title_code,
    'gender',title_row.title_gender,'rankFloor',target_floor,'personalChamberFloor',0,'themeTier',tier_value);
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('rank_title_granted',case when p_rank in ('King','Emperor') then 'IMPERIAL' else 'MAJOR' end,
      p_actor_id,p_target_id,jsonb_build_object('previous',previous,'new',next_values)) returning id into event_id;
  insert into public.imperial_decrees(actor_id,target_id,action,previous_values,new_values,reason,realm_event_id)
    values(p_actor_id,p_target_id,'RANK_TITLE_GRANTED',previous,next_values,left(coalesce(p_reason,''),1000),event_id)
    returning id into decree_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,reason,source,decree_id,event_id)
    values(p_actor_id,p_target_id,'RANK_TITLE_GRANTED',previous,next_values,left(coalesce(p_reason,''),1000),'api',decree_id,event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_target_id,event_id,'rank','A noble decree has been issued',
      'You are now '||title_row.display_title||'. Your rank floor has been updated; your personal Chamber of Souls remains in the Basement with a new theme tier.');
  return jsonb_build_object('memberId',p_target_id,'rank',p_rank,'title',title_row.display_title,
    'floor',target_floor,'chamberFloor',0,'themeTier',tier_value,'chamberId',chamber_id,'eventId',event_id,'decreeId',decree_id);
end;
$$;
create or replace function public.castle_update_own_chamber(
  p_member_id uuid,p_chamber_name text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  member_row public.members;
  profile public.member_world_profiles;
  clean_name text:=nullif(trim(coalesce(p_chamber_name,'')),'');
  floor_value smallint;
  tier_value text;
  chamber_id uuid;
  event_id bigint;
  previous_name text;
begin
  if clean_name is null or char_length(clean_name)>60 then raise exception 'Chamber name must contain 1 to 60 characters'; end if;
  select * into member_row from public.members where id=p_member_id for update;
  if not found or member_row.status<>'active' or member_row.is_banned then raise exception 'Active Signet required'; end if;
  if clean_name='Emperor''s Sanctum' and not public.castle_is_sovereign(p_member_id) then
    raise exception 'The Emperor''s Sanctum is reserved for the configured sovereign';
  end if;
  select * into profile from public.member_world_profiles where member_id=p_member_id for update;
  if not found then raise exception 'Member profile not found'; end if;
  previous_name:=profile.chamber;
  floor_value:=case profile.rank when 'Emperor' then 3 when 'King' then 2 when 'Duke' then 2
    when 'Marquis' then 2 else 1 end;
  tier_value:=case profile.rank when 'Emperor' then 'imperial' when 'King' then 'royal'
    when 'Duke' then 'duke' when 'Marquis' then 'marquis' when 'Count' then 'count'
    when 'Viscount' then 'viscount' when 'Baron' then 'baron' else 'common' end;

  update public.member_world_profiles set chamber=clean_name,floor_number=floor_value,updated_at=now()
    where member_id=p_member_id;
  insert into public.castle_chambers(owner_id,chamber_key,display_name,floor_number,theme_tier,
    visibility_state,rank_requirement,access_policy)
  values(p_member_id,'member:'||p_member_id::text,clean_name,0,tier_value,
    'DISCOVERABLE_LOCKED',null,'OWNER_AND_INVITED')
  on conflict(chamber_key) do update set display_name=excluded.display_name,
    floor_number=0,theme_tier=excluded.theme_tier,rank_requirement=null,updated_at=now()
  where public.castle_chambers.owner_id=p_member_id
  returning id into chamber_id;
  if chamber_id is null then raise exception 'The personal chamber key is already owned by another member'; end if;

  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('personal_chamber_changed','MINOR',p_member_id,p_member_id,
      jsonb_build_object('previous',previous_name,'new',clean_name,'floor',0,'rankFloor',floor_value,'themeTier',tier_value))
    returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,event_id)
    values(p_member_id,p_member_id,'PERSONAL_CHAMBER_CHANGED',
      jsonb_build_object('chamber',previous_name),
      jsonb_build_object('chamber',clean_name,'floor',0,'rankFloor',floor_value,'themeTier',tier_value),event_id);
  return jsonb_build_object('chamber',clean_name,'floor',0,'rankFloor',floor_value,'themeTier',tier_value,
    'chamberId',chamber_id,'eventId',event_id);
end;
$$;

create or replace function public.castle_assign_member_chamber(
  p_actor_id uuid,p_target_id uuid,p_chamber_name text,p_reason text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  target public.members;
  profile public.member_world_profiles;
  chamber public.castle_chambers;
  clean_name text:=nullif(left(trim(coalesce(p_chamber_name,'')),80),'');
  floor_value smallint;
  tier_value text;
  event_id bigint;
  decree_id uuid;
  previous jsonb;
  next_values jsonb;
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Only the Emperor may assign a member chamber'; end if;
  if clean_name is null then raise exception 'Chamber name is required'; end if;
  select * into target from public.members where id=p_target_id for update;
  if not found then raise exception 'Member not found'; end if;
  if target.status<>'active' or target.is_banned then raise exception 'Inactive or banned members cannot receive a chamber'; end if;
  select * into profile from public.member_world_profiles where member_id=p_target_id for update;
  if not found then raise exception 'Member profile not found'; end if;

  floor_value:=case profile.rank when 'Emperor' then 3 when 'King' then 2
    when 'Duke' then 2 when 'Marquis' then 2 else 1 end;
  tier_value:=case profile.rank when 'Emperor' then 'imperial' when 'King' then 'royal'
    when 'Duke' then 'duke' when 'Marquis' then 'marquis' when 'Count' then 'count'
    when 'Viscount' then 'viscount' when 'Baron' then 'baron' else 'common' end;

  previous:=jsonb_build_object('chamber',profile.chamber,'personalChamberFloor',0,'rankFloor',profile.floor_number);
  update public.member_world_profiles set chamber=clean_name,floor_number=floor_value,updated_at=now()
    where member_id=p_target_id;
  insert into public.castle_chambers(owner_id,chamber_key,display_name,floor_number,theme_tier,
    visibility_state,rank_requirement,access_policy)
  values(p_target_id,'member:'||p_target_id::text,clean_name,0,tier_value,
    'DISCOVERABLE_LOCKED',null,'OWNER_AND_INVITED')
  on conflict(chamber_key) do update set display_name=excluded.display_name,
    floor_number=0,theme_tier=excluded.theme_tier,rank_requirement=null,updated_at=now()
  where public.castle_chambers.owner_id=p_target_id
  returning * into chamber;
  if chamber.id is null then raise exception 'The personal chamber key is already owned by another member'; end if;

  next_values:=jsonb_build_object('chamber',clean_name,'floor',0,'rankFloor',floor_value,'themeTier',tier_value);
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('member_chamber_assigned','MAJOR',p_actor_id,p_target_id,
      jsonb_build_object('previous',previous,'new',next_values)) returning id into event_id;
  insert into public.imperial_decrees(actor_id,target_id,action,previous_values,new_values,reason,realm_event_id)
    values(p_actor_id,p_target_id,'CHAMBER_ASSIGNED',previous,next_values,left(coalesce(p_reason,''),1000),event_id)
    returning id into decree_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,reason,source,decree_id,event_id)
    values(p_actor_id,p_target_id,'CHAMBER_ASSIGNED',previous,next_values,left(coalesce(p_reason,''),1000),'api',decree_id,event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_target_id,event_id,'chamber','Your Chamber of Souls has been assigned',
      'The Emperor has assigned your personal Chamber of Souls in the Basement: '||clean_name||'.');
  return jsonb_build_object('memberId',p_target_id,'chamberId',chamber.id,'chamber',clean_name,
    'floor',0,'rankFloor',floor_value,'themeTier',tier_value,'eventId',event_id,'decreeId',decree_id);
end;
$$;

create or replace function public.castle_bind_sovereign(
  p_member_id uuid,p_signet text
) returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  member_row public.members;
  profile public.member_world_profiles;
  cfg public.castle_authority_config;
  chamber_id uuid;
  event_id bigint;
  decree_id uuid;
  previous_values jsonb;
  chamber_name text;
  capacity_value integer;
  capacity_enabled boolean;
begin
  if p_member_id is null or nullif(trim(coalesce(p_signet,'')),'') is null then
    raise exception 'Founder Signet and member id are required';
  end if;

  select * into cfg from public.castle_authority_config where id=1 for update;
  if not found then raise exception 'Castle authority configuration is missing'; end if;
  if cfg.sovereign_member_id is not null and cfg.sovereign_member_id<>p_member_id then
    raise exception 'A different founder Signet is already bound as Emperor';
  end if;

  select * into member_row from public.members where id=p_member_id for update;
  if not found or member_row.status<>'active' or member_row.is_banned then
    raise exception 'Founder Signet must belong to an active member';
  end if;
  if member_row.signet<>p_signet then
    raise exception 'The supplied founder Signet does not match this member';
  end if;

  select * into profile from public.member_world_profiles where member_id=p_member_id for update;
  if not found then
    insert into public.member_world_profiles(
      member_id,rank,chamber,title,title_gender,title_code,floor_number
    ) values(p_member_id,'Commoner','Imperial Chamber','Commoner','neutral','commoner',1)
    returning * into profile;
  end if;

  if exists(select 1 from public.member_world_profiles where rank='Emperor' and member_id<>p_member_id) then
    raise exception 'Another legacy Emperor record remains; resolve it before binding the founder';
  end if;

  select capacity,enabled into capacity_value,capacity_enabled
    from public.castle_rank_capacity where rank_code='Emperor' and title_gender='male' for update;
  if not found or not capacity_enabled or coalesce(capacity_value,0)<1 then
    raise exception 'The male Emperor title capacity must be enabled with capacity one';
  end if;

  previous_values:=jsonb_build_object(
    'rank',profile.rank,'title',profile.title,'titleCode',profile.title_code,
    'rankFloor',profile.floor_number,'chamber',profile.chamber
  );
  chamber_name:=coalesce(nullif(trim(profile.chamber),''),'Imperial Chamber');
  if chamber_name='Unchosen Chamber' then chamber_name:='Imperial Chamber'; end if;

  update public.member_world_profiles
    set rank='Emperor',title='Emperor',title_code='emperor',
        title_gender='male',floor_number=3,chamber=chamber_name,updated_at=now()
    where member_id=p_member_id;

  update public.castle_authority_config set sovereign_member_id=p_member_id,updated_at=now() where id=1;

  insert into public.castle_chambers(
    owner_id,chamber_key,display_name,floor_number,theme_tier,
    visibility_state,rank_requirement,access_policy,invitation_policy,status
  ) values(
    p_member_id,'member:'||p_member_id::text,chamber_name,0,'imperial',
    'DISCOVERABLE_LOCKED',null,'OWNER_AND_INVITED','SOVEREIGN','active'
  )
  on conflict(chamber_key) do update set
    display_name=excluded.display_name,floor_number=0,theme_tier='imperial',
    rank_requirement=null,access_policy='OWNER_AND_INVITED',
    invitation_policy='SOVEREIGN',status='active',updated_at=now()
  where public.castle_chambers.owner_id=p_member_id
  returning id into chamber_id;
  if chamber_id is null then raise exception 'The founder chamber key is already owned by another member'; end if;

  insert into public.member_permissions(
    member_id,permission,granted,metadata,granted_by,granted_by_member_id,
    revoked_at,expires_at,updated_at
  ) values(
    p_member_id,'chamber.imperial',true,
    jsonb_build_object('reason','Founder Signet bootstrap'),
    'system',p_member_id,null,null,now()
  )
  on conflict(member_id,permission) do update set
    granted=true,metadata=excluded.metadata,granted_by='system',
    granted_by_member_id=p_member_id,revoked_at=null,expires_at=null,updated_at=now();

  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('sovereign_signet_bound','IMPERIAL',p_member_id,p_member_id,
      jsonb_build_object('signet',p_signet,'previous',previous_values,
        'new',jsonb_build_object('rank','Emperor','title','Emperor','rankFloor',3,'personalChamberFloor',0,'chamber',chamber_name)))
    returning id into event_id;
  insert into public.imperial_decrees(
    actor_id,target_id,action,previous_values,new_values,reason,realm_event_id
  ) values(
    p_member_id,p_member_id,'SOVEREIGN_SIGNET_BOUND',previous_values,
    jsonb_build_object('rank','Emperor','title','Emperor','rankFloor',3,'personalChamberFloor',0,'chamber',chamber_name),
    'Founder Signet bootstrap',event_id
  ) returning id into decree_id;
  insert into public.castle_audit_log(
    actor_id,target_id,action,previous_values,new_values,reason,source,decree_id,event_id
  ) values(
    p_member_id,p_member_id,'SOVEREIGN_SIGNET_BOUND',previous_values,
    jsonb_build_object('rank','Emperor','title','Emperor','rankFloor',3,'personalChamberFloor',0,'chamber',chamber_name),
    'Founder Signet bootstrap','system',decree_id,event_id
  );
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_member_id,event_id,'sovereign','Your Founder Signet is bound',
      'Your Signet is now recognized as the sole Emperor of the Netherworld Castle.');

  return jsonb_build_object(
    'memberId',p_member_id,'chamberId',chamber_id,'rank','Emperor',
    'title','Emperor','floor',3,'chamberFloor',0,'sovereign',true,'eventId',event_id,'decreeId',decree_id
  );
end;
$$;

revoke all on function public.castle_bind_sovereign(uuid,text) from public,anon,authenticated;
grant execute on function public.castle_bind_sovereign(uuid,text) to service_role;

commit;



-- ============================================================================
-- SOURCE MIGRATION: supabase/migrations/20261121_castle_master_configuration.sql
-- ============================================================================

-- NETHERWORLD CASTLE MASTER CONFIGURATION
-- Idempotent consolidation layer for the castle-only architecture.
-- Apply after the existing castle authority/staff/chamber migrations.
begin;

-- ---------------------------------------------------------------------------
-- 1. Canonical rank/title capacities.
-- Female and male capacities are separate records by design.
-- ---------------------------------------------------------------------------
update public.castle_rank_capacity set capacity=null, enabled=true where rank_code='Commoner' and title_gender in ('male','female','neutral');
update public.castle_rank_capacity set capacity=5000, enabled=true where rank_code='Baron' and title_gender in ('male','female');
update public.castle_rank_capacity set capacity=2500, enabled=true where rank_code='Viscount' and title_gender in ('male','female');
update public.castle_rank_capacity set capacity=1000, enabled=true where rank_code='Count' and title_gender in ('male','female');
update public.castle_rank_capacity set capacity=500, enabled=true where rank_code='Marquis' and title_gender in ('male','female');
update public.castle_rank_capacity set capacity=250, enabled=true where rank_code='Duke' and title_gender in ('male','female');
update public.castle_rank_capacity set capacity=100, enabled=true where rank_code='King' and title_gender in ('male','female');
update public.castle_rank_capacity set capacity=1, enabled=true where rank_code='Emperor' and title_gender='male';
update public.castle_rank_capacity set capacity=1, enabled=true where rank_code='Emperor' and title_gender='female';
update public.castle_rank_capacity set capacity=0, enabled=false where rank_code='Emperor' and title_gender='neutral';

insert into public.castle_rank_capacity(rank_code,title_gender,capacity,enabled)
values
 ('Commoner','male',null,true),('Commoner','female',null,true),('Commoner','neutral',null,true),
 ('Baron','male',5000,true),('Baron','female',5000,true),
 ('Viscount','male',2500,true),('Viscount','female',2500,true),
 ('Count','male',1000,true),('Count','female',1000,true),
 ('Marquis','male',500,true),('Marquis','female',500,true),
 ('Duke','male',250,true),('Duke','female',250,true),
 ('King','male',100,true),('King','female',100,true),
 ('Emperor','male',1,true),('Emperor','female',1,true),('Emperor','neutral',0,false)
on conflict(rank_code,title_gender) do update set capacity=excluded.capacity,enabled=excluded.enabled;

insert into public.castle_titles(title_code,rank_code,title_gender,display_title,enabled)
values
 ('commoner','Commoner','neutral','Commoner',true),
 ('baron','Baron','male','Baron',true),('baroness','Baron','female','Baroness',true),
 ('viscount','Viscount','male','Viscount',true),('viscountess','Viscount','female','Viscountess',true),
 ('count','Count','male','Count',true),('countess','Count','female','Countess',true),
 ('marquis','Marquis','male','Marquis',true),('marchioness','Marquis','female','Marchioness',true),
 ('duke','Duke','male','Duke',true),('duchess','Duke','female','Duchess',true),
 ('king','King','male','King',true),('queen','King','female','Queen',true),
 ('emperor','Emperor','male','Emperor',true),('empress','Emperor','female','Empress',true)
on conflict(title_code) do update set
 rank_code=excluded.rank_code,title_gender=excluded.title_gender,
 display_title=excluded.display_title,enabled=true;

-- If legacy data contains multiple Emperor title records, retain the configured
-- sovereign and safely move all others to King before the unique index is used.
do $$
declare
  sovereign_id uuid;
begin
  select sovereign_member_id into sovereign_id
  from public.castle_authority_config where id=1;

  if sovereign_id is not null then
    update public.member_world_profiles
    set rank='King',title='King',title_code='king',title_gender='male',floor_number=2,updated_at=now()
    where title_code='emperor' and member_id<>sovereign_id;
  else
    update public.member_world_profiles
    set rank='King',title='King',title_code='king',title_gender='male',floor_number=2,updated_at=now()
    where title_code='emperor';
  end if;
end $$;

-- Exactly one Emperor title identity. The Empress is a distinct title variant.
create unique index if not exists castle_one_male_emperor_idx
on public.member_world_profiles(title_code)
where title_code='emperor';

-- ---------------------------------------------------------------------------
-- 2. Personal Chambers of Souls are always Basement B1.
-- Rank floor is independent metadata.
-- ---------------------------------------------------------------------------
update public.castle_chambers
set floor_number=0,rank_requirement=null,updated_at=now()
where chamber_key like 'member:%';

-- ---------------------------------------------------------------------------
-- 3. Canonical castle locations and household roles.
-- The presentation gender is a role-pattern hint, not an access restriction.
-- All staff actions remain talk/help/navigate only.
-- ---------------------------------------------------------------------------
update public.world_npcs
set
  available_actions=array['talk','help','navigate']::text[],
  metadata=coalesce(metadata,'{}'::jsonb) ||
    case
      when name ilike '%Mara the Bone-Merchant%' then jsonb_build_object(
        'legacy_name','Mara the Bone-Merchant','role','senior_chambermaid',
        'presentation_gender','female','destination','First Floor Guest Chambers',
        'directions','Proceed through the Grand Hall and follow the lower-noble chamber passage.'
      )
      when name ilike '%Ashen Beggar%' then jsonb_build_object(
        'legacy_name','The Ashen Beggar','role','castle_guide',
        'presentation_gender','male','destination','Oracle Walkway',
        'directions','From the Grand Hall, take the left walkway toward the Oracle Wing.'
      )
      when name ilike '%Wailing Huntsman%' then jsonb_build_object(
        'legacy_name','The Wailing Huntsman','role','gate_guard',
        'presentation_gender','male','destination','Grand Hall',
        'directions','The Grand Hall lies directly beyond the Signet Portal.'
      )
      when name ilike '%Hollow Stag-Keeper%' then jsonb_build_object(
        'legacy_name','The Hollow Stag-Keeper','role','gallery_attendant',
        'presentation_gender','male','destination','Second Floor Gallery Wing',
        'directions','Take the main stair to the Second Floor; the Gallery Wing entrance is ahead.'
      )
      when name ilike '%Veiled Acolyte%' then jsonb_build_object(
        'legacy_name','The Veiled Acolyte','role','imperial_attendant',
        'presentation_gender','female','destination','Imperial Sanctum',
        'directions','The Imperial Sanctum is on the restricted Third Floor and requires imperial access.'
      )
      when name ilike '%Keeper of Ashes%' then jsonb_build_object(
        'legacy_name','The Keeper of Ashes','role','archive_attendant',
        'presentation_gender','male','destination','Hall of Fame',
        'directions','Proceed to the Second Floor Gallery Wing and follow the gold-marked corridor.'
      )
      else jsonb_build_object(
        'role',coalesce(metadata->>'role','castle_staff'),
        'presentation_gender',coalesce(metadata->>'presentation_gender','neutral')
      )
    end
where active=true;

-- Explicitly prevent the household registry from becoming an RPG interaction
-- catalog, even if legacy rows contain old action names.
update public.world_npcs
set available_actions=array['talk','help','navigate']::text[]
where active=true;

-- ---------------------------------------------------------------------------
-- 4. Default atmosphere is presentation-only.
-- ---------------------------------------------------------------------------
update public.realm_config
set special_effects=coalesce(special_effects,'{}'::jsonb) || jsonb_build_object('castleAtmosphere','WATCHFUL'),updated_at=now()
where id=1;

commit;



-- ============================================================================
-- SOURCE MIGRATION: supabase/migrations/20261126_realm_messages_channels.sql
-- ============================================================================

-- Canonical community message fields used by the public and Council Hall API.
-- Safe to apply repeatedly to databases created from older castle schema snapshots.
begin;

create table if not exists public.realm_messages (
  id bigint generated always as identity primary key,
  visitor_key text not null,
  display_name text not null default 'Anonymous Soul',
  rank text not null default 'Commoner',
  chamber text not null default 'Unchosen Chamber',
  title text not null default '',
  channel text not null default 'public',
  message text not null check (char_length(message) between 3 and 500),
  status text not null default 'published' check (status in ('published','hidden','flagged')),
  created_at timestamptz not null default now()
);

alter table public.realm_messages
  add column if not exists rank text not null default 'Commoner',
  add column if not exists chamber text not null default 'Unchosen Chamber',
  add column if not exists title text not null default '',
  add column if not exists channel text not null default 'public';

update public.realm_messages
set
  rank = coalesce(nullif(rank, ''), 'Commoner'),
  chamber = coalesce(nullif(chamber, ''), 'Unchosen Chamber'),
  title = coalesce(title, ''),
  channel = case
    when visitor_key = 'royal-herald' then 'decrees'
    when channel is null or channel = '' then 'public'
    else channel
  end;

create index if not exists realm_messages_channel_created_idx
  on public.realm_messages(channel, created_at desc);

alter table public.realm_messages enable row level security;
revoke all on public.realm_messages from anon, authenticated;
grant all on table public.realm_messages to service_role;
grant usage, select on sequence public.realm_messages_id_seq to service_role;

commit;



-- ============================================================================
-- SOURCE MIGRATION: supabase/migrations/20261127_legacy_function_security.sql
-- ============================================================================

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




-- ============================================================================
-- SOURCE MIGRATION: supabase/migrations/20261128_oracle_live_session_leases.sql
-- ============================================================================

begin;

-- ============================================================
-- ORACLE LIVE DISTRIBUTED SESSION LEASES
-- Enforces one live connection per member and a global 40-session cap
-- across separate Vercel Function instances.
-- ============================================================

create table if not exists public.oracle_live_sessions (
  member_id uuid primary key references public.members(id) on delete cascade,
  session_id uuid not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists oracle_live_sessions_expiry_idx
  on public.oracle_live_sessions(expires_at);

alter table public.oracle_live_sessions enable row level security;
revoke all on public.oracle_live_sessions from public, anon, authenticated;
grant all on public.oracle_live_sessions to service_role;

create or replace function public.acquire_oracle_live_session(
  p_member_id uuid,
  p_session_id uuid,
  p_lease_seconds integer default 900
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  acquired boolean := false;
  lease_seconds integer := greatest(60, least(coalesce(p_lease_seconds, 900), 1800));
begin
  if p_member_id is null or p_session_id is null then
    return false;
  end if;

  -- Serialize acquisition so concurrent Vercel instances share one global cap.
  perform pg_advisory_xact_lock(12793451, 1);

  delete from public.oracle_live_sessions
  where expires_at <= now();

  if exists (
    select 1 from public.oracle_live_sessions
    where member_id = p_member_id
  ) then
    return false;
  end if;

  if (select count(*) from public.oracle_live_sessions) >= 40 then
    return false;
  end if;

  insert into public.oracle_live_sessions(member_id, session_id, expires_at, created_at, updated_at)
  values (p_member_id, p_session_id, now() + (lease_seconds * interval '1 second'), now(), now())
  on conflict (member_id) do nothing
  returning true into acquired;

  return coalesce(acquired, false);
end;
$$;

create or replace function public.release_oracle_live_session(
  p_member_id uuid,
  p_session_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  affected integer := 0;
begin
  if p_member_id is null or p_session_id is null then
    return false;
  end if;

  delete from public.oracle_live_sessions
  where member_id = p_member_id
    and session_id = p_session_id;
  get diagnostics affected = row_count;
  return affected > 0;
end;
$$;

revoke all on function public.acquire_oracle_live_session(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.release_oracle_live_session(uuid, uuid) from public, anon, authenticated;
grant execute on function public.acquire_oracle_live_session(uuid, uuid, integer) to service_role;
grant execute on function public.release_oracle_live_session(uuid, uuid) to service_role;

commit;



-- ============================================================================
-- SOURCE MIGRATION: supabase/migrations/20261129_oracle_live_lease_renewal.sql
-- ============================================================================

begin;

-- Renew an existing Oracle Live lease without allowing a stale or replaced
-- connection to extend another session's lease.
create or replace function public.renew_oracle_live_session(
  p_member_id uuid,
  p_session_id uuid,
  p_lease_seconds integer default 900
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  affected integer := 0;
  lease_seconds integer := greatest(60, least(coalesce(p_lease_seconds, 900), 1800));
begin
  if p_member_id is null or p_session_id is null then
    return false;
  end if;

  update public.oracle_live_sessions
  set expires_at = now() + (lease_seconds * interval '1 second'),
      updated_at = now()
  where member_id = p_member_id
    and session_id = p_session_id
    and expires_at > now();

  get diagnostics affected = row_count;
  return affected > 0;
end;
$$;

revoke all on function public.renew_oracle_live_session(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.renew_oracle_live_session(uuid, uuid, integer) to service_role;

commit;
-- Netherworld Castle — initial application schema
-- Target: Supabase PostgreSQL 17
-- This file is intended for a deliberate first schema installation.
-- It does not create an Emperor, assign sovereign authority, create Auth users,
-- or grant authority based on a public signet.
--
-- Security principles:
--   * Authorization records are separate from rank, title, and chamber records.
--   * All public-schema tables have RLS enabled.
--   * Private helper functions live in the unexposed private schema.
--   * No SECURITY DEFINER function is exposed from public.
--   * Data API grants are explicit because new tables may not be exposed by default.

begin;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- MEDIA AND MEMBER IDENTITY
-- ---------------------------------------------------------------------------

create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete set null,
  storage_bucket text not null,
  storage_path text not null,
  media_type text not null check (media_type in ('IMAGE','VIDEO','AUDIO','DOCUMENT')),
  title text,
  visibility_state text not null default 'PRIVATE'
    check (visibility_state in ('PUBLIC','PRIVATE','RESTRICTED')),
  processing_state text not null default 'READY'
    check (processing_state in ('PENDING','READY','FAILED','ARCHIVED')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (storage_bucket, storage_path)
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  signet text check (signet is null or char_length(signet) between 2 and 80),
  bio text check (bio is null or char_length(bio) <= 1200),
  avatar_asset_id uuid references public.media_assets(id) on delete set null,
  visibility_state text not null default 'PRIVATE'
    check (visibility_state in ('PUBLIC','PRIVATE')),
  account_status text not null default 'ACTIVE'
    check (account_status in ('ACTIVE','SUSPENDED','BANNED')),
  -- Only the server-side Signet API may read or update this digest.
  recovery_key_hash text,
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists profiles_signet_lower_uidx
  on public.profiles (lower(signet))
  where signet is not null;

create table if not exists public.member_preferences (
  member_id uuid primary key references auth.users(id) on delete cascade,
  ambient_audio_enabled boolean not null default false,
  master_volume numeric(4,3) not null default 0.35
    check (master_volume between 0 and 1),
  ambience_levels jsonb not null default '{}'::jsonb,
  reduced_motion boolean not null default false,
  navigation_mode text not null default 'ADAPTIVE'
    check (navigation_mode in ('KEYBOARD','CLICK_TO_MOVE','TOUCH','ADAPTIVE')),
  transition_mode text not null default 'BOTH'
    check (transition_mode in ('CINEMATIC','INSTANT','BOTH')),
  color_contrast text not null default 'STANDARD'
    check (color_contrast in ('STANDARD','HIGH')),
  text_scale text not null default 'NORMAL'
    check (text_scale in ('NORMAL','LARGE','EXTRA_LARGE')),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- NOBILITY, TITLES, CAPACITY, PERMISSIONS AND AUTHORITY
-- ---------------------------------------------------------------------------

create table if not exists public.nobility_ranks (
  rank_code text primary key,
  hierarchy_order smallint not null unique check (hierarchy_order between 1 and 8),
  masculine_title text not null,
  feminine_title text not null,
  floor_code text not null check (floor_code in ('FIRST','SECOND','THIRD')),
  is_sovereign_rank boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.nobility_titles (
  title_code text primary key,
  rank_code text not null references public.nobility_ranks(rank_code),
  title_gender text not null check (title_gender in ('male','female','neutral')),
  display_title text not null,
  enabled boolean not null default true,
  unique (title_code, rank_code, title_gender)
);

create table if not exists public.rank_capacities (
  rank_code text not null references public.nobility_ranks(rank_code),
  title_gender text not null check (title_gender in ('male','female','neutral')),
  capacity_mode text not null check (capacity_mode in ('LIMITED','UNLIMITED','UNCONFIGURED')),
  capacity integer,
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (rank_code, title_gender),
  check (
    (capacity_mode = 'LIMITED' and capacity is not null and capacity >= 0)
    or (capacity_mode in ('UNLIMITED','UNCONFIGURED') and capacity is null)
  ),
  check (
    rank_code <> 'emperor'
    or title_gender <> 'male'
    or (capacity_mode = 'LIMITED' and capacity = 1 and enabled = true)
  )
);

create table if not exists public.member_titles (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references auth.users(id) on delete cascade,
  rank_code text not null,
  title_code text not null,
  title_gender text not null check (title_gender in ('male','female','neutral')),
  is_current boolean not null default true,
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  reason text,
  foreign key (title_code, rank_code, title_gender)
    references public.nobility_titles(title_code, rank_code, title_gender)
);

create unique index if not exists member_titles_one_current_uidx
  on public.member_titles(member_id) where is_current = true;
drop index if exists public.member_titles_one_emperor_uidx;
create unique index member_titles_one_emperor_uidx
  on public.member_titles(rank_code, title_gender)
  where is_current = true and rank_code = 'emperor';

create table if not exists public.permission_catalog (
  permission_code text primary key,
  description text not null,
  permission_group text not null default 'ADMINISTRATION',
  is_admin_permission boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.member_permissions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references auth.users(id) on delete cascade,
  permission_code text not null references public.permission_catalog(permission_code),
  granted boolean not null default true,
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  reason text,
  unique (member_id, permission_code, granted_at)
);

create index if not exists member_permissions_active_lookup_idx
  on public.member_permissions(member_id, permission_code)
  where granted = true and revoked_at is null;

create table if not exists public.authority_assignments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references auth.users(id) on delete cascade,
  authority_code text not null check (authority_code in ('SOVEREIGN')),
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  reason text
);

create unique index if not exists authority_one_active_sovereign_uidx
  on public.authority_assignments(authority_code)
  where authority_code = 'SOVEREIGN' and revoked_at is null;

create table if not exists public.realm_settings (
  singleton boolean primary key default true check (singleton = true),
  rank_challenge_mode text not null default 'OFF'
    check (rank_challenge_mode in ('OFF','EMPEROR_ONLY','APPROVAL_REQUIRED','AUTOMATIC')),
  default_transition_mode text not null default 'BOTH'
    check (default_transition_mode in ('CINEMATIC','INSTANT','BOTH')),
  ambient_audio_default boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into public.realm_settings(singleton, rank_challenge_mode)
values (true, 'OFF')
on conflict (singleton) do nothing;

create table if not exists public.atmosphere_settings (
  singleton boolean primary key default true check (singleton = true),
  lighting_profile text not null default 'MOONLIT'
    check (lighting_profile in ('MOONLIT','TORCHLIT','CANDLELIT','IMPERIAL','CUSTOM')),
  weather_profile text not null default 'FOG'
    check (weather_profile in ('CLEAR','MIST','FOG','RAIN')),
  time_of_day text not null default 'NIGHT'
    check (time_of_day in ('DAWN','DAY','DUSK','NIGHT')),
  fog_density numeric(4,3) not null default 0.250
    check (fog_density between 0 and 1),
  global_audio_enabled boolean not null default false,
  audio_mix jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

insert into public.atmosphere_settings(singleton)
values (true)
on conflict (singleton) do nothing;


create table if not exists public.rank_challenges (
  id uuid primary key default gen_random_uuid(),
  challenger_id uuid not null references auth.users(id) on delete cascade,
  target_member_id uuid not null references auth.users(id) on delete cascade,
  target_rank text not null references public.nobility_ranks(rank_code),
  status text not null default 'PENDING'
    check (status in ('PENDING','APPROVED','REJECTED','CANCELLED')),
  reason text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (target_rank <> 'emperor')
);

-- ---------------------------------------------------------------------------
-- CASTLE WORLD, ROOMS, CONNECTIONS AND DOORS
-- ---------------------------------------------------------------------------

create table if not exists public.world_floors (
  floor_code text primary key check (floor_code in ('ENTRANCE','BASEMENT','FIRST','SECOND','THIRD')),
  display_name text not null,
  floor_order smallint not null unique,
  description text not null default ''
);

create table if not exists public.world_locations (
  location_id text primary key,
  display_name text not null,
  floor_code text not null references public.world_floors(floor_code),
  access_class text not null
    check (access_class in ('PUBLIC','AUTHENTICATED','OWNER','INVITATION','RANK_POLICY','PERMISSION','SOVEREIGN','RESTRICTED')),
  location_kind text not null
    check (location_kind in ('threshold','corridor','hall','chamber','office','gallery')),
  is_active boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.world_doors (
  door_id text primary key,
  presentation_state text not null default 'CLOSED'
    check (presentation_state in ('CLOSED','OPENING','OPEN','CLOSING','LOCKED','UNAVAILABLE')),
  metadata jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.world_connections (
  connection_id text primary key,
  from_location_id text not null references public.world_locations(location_id),
  to_location_id text not null references public.world_locations(location_id),
  door_id text not null references public.world_doors(door_id),
  movement_kind text not null check (movement_kind in ('WALK','STAIRS','DOOR')),
  transition_mode text not null check (transition_mode in ('CINEMATIC','INSTANT','BOTH')),
  two_way boolean not null default true,
  is_active boolean not null default true,
  check (from_location_id <> to_location_id)
);

create index if not exists world_connections_from_idx
  on public.world_connections(from_location_id) where is_active = true;
create index if not exists world_connections_to_idx
  on public.world_connections(to_location_id) where is_active = true;

-- ---------------------------------------------------------------------------
-- PERSONAL CHAMBERS AND ACCESS
-- ---------------------------------------------------------------------------

create table if not exists public.member_chambers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  location_id text generated always as ('MEMBER_CHAMBER:' || owner_id::text) stored unique,
  floor_code text not null default 'BASEMENT' check (floor_code = 'BASEMENT'),
  theme_tier text not null default 'COMMONER'
    check (theme_tier in ('COMMONER','BARON','VISCOUNT','COUNT','MARQUIS','DUKE','ROYAL','IMPERIAL')),
  visibility_state text not null default 'DISCOVERABLE_LOCKED'
    check (visibility_state in ('PUBLIC','DISCOVERABLE_LOCKED')),
  access_policy text not null default 'OWNER_AND_EXPLICIT'
    check (access_policy in ('PUBLIC','OWNER_ONLY','OWNER_AND_EXPLICIT','INVITATION','CONFIGURED_RANK')),
  invitation_policy text not null default 'OWNER_APPROVAL'
    check (invitation_policy in ('CLOSED','OWNER_APPROVAL','OPEN_INVITATIONS')),
  rank_requirement text references public.nobility_ranks(rank_code),
  customization jsonb not null default '{}'::jsonb,
  status text not null default 'ACTIVE' check (status in ('ACTIVE','LOCKED','ARCHIVED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (access_policy <> 'CONFIGURED_RANK' or rank_requirement is not null)
);

create table if not exists public.chamber_access (
  id uuid primary key default gen_random_uuid(),
  chamber_id uuid not null references public.member_chambers(id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  access_type text not null default 'EXPLICIT'
    check (access_type in ('EXPLICIT','INVITATION','RANK_POLICY')),
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  expires_at timestamptz,
  unique (chamber_id, member_id)
);

create table if not exists public.chamber_invitations (
  id uuid primary key default gen_random_uuid(),
  chamber_id uuid not null references public.member_chambers(id) on delete cascade,
  inviter_id uuid not null references auth.users(id) on delete cascade,
  invitee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'PENDING'
    check (status in ('PENDING','ACCEPTED','DECLINED','REVOKED','EXPIRED')),
  message text check (message is null or char_length(message) <= 500),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (inviter_id <> invitee_id)
);

-- ---------------------------------------------------------------------------
-- GALLERY, MEDIA COLLECTIONS AND ORACLE
-- ---------------------------------------------------------------------------

create table if not exists public.gallery_corridors (
  location_id text primary key references public.world_locations(location_id) on delete restrict,
  display_name text not null,
  primary_accent text not null check (primary_accent ~ '^#[0-9A-Fa-f]{6}$'),
  secondary_accent text not null check (secondary_accent ~ '^#[0-9A-Fa-f]{6}$'),
  prestige text not null default 'STANDARD' check (prestige in ('STANDARD','HIGHEST')),
  display_order smallint not null unique,
  check (location_id in (
    'SECOND_GALLERY_OTM','SECOND_GALLERY_OTN','SECOND_GALLERY_CLEAVE',
    'SECOND_GALLERY_TAPE','SECOND_GALLERY_STUFF','SECOND_GALLERY_MIX',
    'SECOND_GALLERY_HANDGAG','SECOND_GALLERY_BLINDFOLD','SECOND_GALLERY_OTHER',
    'SECOND_GALLERY_HALL_OF_FAME'
  ))
);

create table if not exists public.gallery_items (
  id uuid primary key default gen_random_uuid(),
  corridor_id text not null references public.gallery_corridors(location_id) on delete restrict,
  media_asset_id uuid not null references public.media_assets(id) on delete restrict,
  title text not null check (char_length(title) between 1 and 180),
  description text check (description is null or char_length(description) <= 3000),
  visibility_state text not null default 'PUBLIC'
    check (visibility_state in ('PUBLIC','RESTRICTED','ARCHIVED')),
  display_order integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.saved_collections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  description text check (description is null or char_length(description) <= 1000),
  visibility_state text not null default 'PRIVATE'
    check (visibility_state in ('PRIVATE','PUBLIC')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.collection_items (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null references public.saved_collections(id) on delete cascade,
  media_asset_id uuid not null references public.media_assets(id) on delete cascade,
  note text check (note is null or char_length(note) <= 500),
  display_order integer not null default 0,
  added_at timestamptz not null default now(),
  unique (collection_id, media_asset_id)
);

create table if not exists public.oracle_configuration (
  singleton boolean primary key default true check (singleton = true),
  enabled boolean not null default true,
  configuration jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

insert into public.oracle_configuration(singleton, enabled)
values (true, true)
on conflict (singleton) do nothing;

create table if not exists public.oracle_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  entry_type text not null default 'CONVERSATION'
    check (entry_type in ('CONVERSATION','NOTE','SAVED_RESPONSE','PREFERENCE')),
  title text,
  content jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- COMMUNITY, ANNOUNCEMENTS AND DECREES
-- ---------------------------------------------------------------------------

create table if not exists public.community_spaces (
  id uuid primary key default gen_random_uuid(),
  location_id text references public.world_locations(location_id) on delete set null,
  slug text not null unique,
  display_name text not null,
  description text check (description is null or char_length(description) <= 1500),
  visibility_state text not null default 'PUBLIC'
    check (visibility_state in ('PUBLIC','INVITATION','RESTRICTED')),
  status text not null default 'ACTIVE' check (status in ('ACTIVE','LOCKED','ARCHIVED')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.community_memberships (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.community_spaces(id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  member_role text not null default 'MEMBER'
    check (member_role in ('MEMBER','MODERATOR','OWNER')),
  status text not null default 'ACTIVE'
    check (status in ('PENDING','ACTIVE','MUTED','REMOVED')),
  joined_at timestamptz not null default now(),
  unique (space_id, member_id)
);

create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.community_spaces(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 10000),
  status text not null default 'PUBLISHED'
    check (status in ('DRAFT','PUBLISHED','HIDDEN','REMOVED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.community_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 5000),
  status text not null default 'PUBLISHED'
    check (status in ('PUBLISHED','HIDDEN','REMOVED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 180),
  body text not null check (char_length(body) between 1 and 12000),
  audience text not null default 'PUBLIC'
    check (audience in ('PUBLIC','AUTHENTICATED')),
  status text not null default 'DRAFT'
    check (status in ('DRAFT','PUBLISHED','ARCHIVED')),
  published_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.imperial_decrees (
  id uuid primary key default gen_random_uuid(),
  decree_number bigint generated by default as identity unique,
  title text not null check (char_length(title) between 1 and 180),
  body text not null check (char_length(body) between 1 and 20000),
  action_code text not null default 'ANNOUNCEMENT',
  actor_id uuid not null references auth.users(id) on delete restrict,
  target_member_id uuid references auth.users(id) on delete set null,
  previous_values jsonb not null default '{}'::jsonb,
  new_values jsonb not null default '{}'::jsonb,
  status text not null default 'PUBLISHED'
    check (status in ('DRAFT','PUBLISHED','REVOKED')),
  created_at timestamptz not null default now(),
  published_at timestamptz
);

-- ---------------------------------------------------------------------------
-- NPC RESIDENTS, RELATIONSHIPS, MODERATION AND HISTORY
-- ---------------------------------------------------------------------------

create table if not exists public.npc_definitions (
  id uuid primary key default gen_random_uuid(),
  npc_code text not null unique,
  display_name text not null,
  role_code text not null
    check (role_code in ('MAID','CHAMBER_ATTENDANT','HOUSEKEEPER','GALLERY_ATTENDANT','ARCHIVE_ATTENDANT','GUARD','GATE_GUARD','SENTRY','GUIDE','DOOR_ATTENDANT')),
  location_id text references public.world_locations(location_id) on delete set null,
  active boolean not null default true,
  appearance jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.npc_dialogue (
  id uuid primary key default gen_random_uuid(),
  npc_id uuid not null references public.npc_definitions(id) on delete cascade,
  trigger_code text not null,
  dialogue_text text not null check (char_length(dialogue_text) between 1 and 3000),
  required_access_class text,
  active boolean not null default true,
  display_order integer not null default 0
);

create table if not exists public.family_connections (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  target_member_id uuid not null references auth.users(id) on delete cascade,
  relationship_type text not null
    check (relationship_type in ('FAMILY','PARTNER','HOUSEHOLD','OTHER')),
  status text not null default 'PENDING'
    check (status in ('PENDING','ACCEPTED','DECLINED','BLOCKED','ENDED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester_id <> target_member_id),
  unique (requester_id, target_member_id, relationship_type)
);

create table if not exists public.moderation_records (
  id uuid primary key default gen_random_uuid(),
  target_member_id uuid not null references auth.users(id) on delete cascade,
  moderator_id uuid not null references auth.users(id) on delete restrict,
  action_code text not null
    check (action_code in ('WARNING','MUTE','SUSPEND','BAN','UNBAN','CONTENT_REVIEW','CONTENT_REMOVAL')),
  reason text not null check (char_length(reason) between 1 and 2000),
  status text not null default 'ACTIVE' check (status in ('ACTIVE','REVERSED','EXPIRED')),
  created_at timestamptz not null default now(),
  expires_at timestamptz
);

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  target_member_id uuid references auth.users(id) on delete set null,
  action_code text not null,
  target_table text,
  target_record_id text,
  previous_values jsonb not null default '{}'::jsonb,
  new_values jsonb not null default '{}'::jsonb,
  source text not null default 'APPLICATION',
  created_at timestamptz not null default now()
);

create table if not exists public.activity_events (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete cascade,
  event_code text not null,
  location_id text references public.world_locations(location_id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.member_chronicles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  event_code text not null,
  title text not null,
  details jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- PRIVATE AUTHORIZATION HELPERS
-- ---------------------------------------------------------------------------

create or replace function private.has_permission(p_permission_code text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1
    from public.member_permissions mp
    where mp.member_id = (select auth.uid())
      and mp.permission_code = p_permission_code
      and mp.granted = true
      and mp.revoked_at is null
      and (mp.expires_at is null or mp.expires_at > pg_catalog.now())
  );
$$;

create or replace function private.is_sovereign()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $fn$
  select exists (
    select 1
    from public.authority_assignments aa
    where aa.member_id = (select auth.uid())
      and aa.authority_code = 'SOVEREIGN'
      and aa.revoked_at is null
  );
$fn$;

create or replace function private.is_active_member()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $fn$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.account_status = 'ACTIVE'
  );
$fn$;

create or replace function private.owns_chamber(p_chamber_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1 from public.member_chambers mc
    where mc.id = p_chamber_id and mc.owner_id = (select auth.uid())
  );
$$;

create or replace function private.can_access_chamber(p_chamber_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $fn$
  select
    private.owns_chamber(p_chamber_id)
    or exists (
      select 1
      from public.member_chambers mc
      join public.chamber_access ca on ca.chamber_id = mc.id
      where mc.id = p_chamber_id
        and mc.access_policy = 'OWNER_AND_EXPLICIT'
        and mc.status = 'ACTIVE'
        and ca.member_id = (select auth.uid())
        and (ca.expires_at is null or ca.expires_at > pg_catalog.now())
    )
    or exists (
      select 1
      from public.member_chambers mc
      join public.chamber_invitations ci on ci.chamber_id = mc.id
      where mc.id = p_chamber_id
        and mc.access_policy = 'INVITATION'
        and mc.status = 'ACTIVE'
        and ci.invitee_id = (select auth.uid())
        and ci.status = 'ACCEPTED'
        and (ci.expires_at is null or ci.expires_at > pg_catalog.now())
    )
    or exists (
      select 1 from public.member_chambers mc
      where mc.id = p_chamber_id
        and mc.visibility_state = 'PUBLIC'
        and mc.access_policy = 'PUBLIC'
        and mc.status = 'ACTIVE'
    )
    or exists (
      select 1
      from public.member_chambers mc
      join public.member_titles mt
        on mt.member_id = (select auth.uid()) and mt.is_current = true
      join public.nobility_ranks current_rank on current_rank.rank_code = mt.rank_code
      join public.nobility_ranks required_rank on required_rank.rank_code = mc.rank_requirement
      where mc.id = p_chamber_id
        and mc.access_policy = 'CONFIGURED_RANK'
        and mc.rank_requirement is not null
        and mc.status = 'ACTIVE'
        and current_rank.hierarchy_order <= required_rank.hierarchy_order
    )
    or (select private.has_permission('ADMIN_CHAMBERS'))
    or (select private.is_sovereign());
$fn$;

create or replace function public.can_access_chamber(p_chamber_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = pg_catalog
as $fn$
  select (select private.is_active_member())
    and (select private.can_access_chamber(p_chamber_id));
$fn$;

revoke all on function public.can_access_chamber(uuid) from public, anon;
grant execute on function public.can_access_chamber(uuid) to authenticated;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

-- New accounts receive only a Commoner title and a private chamber.
-- This trigger deliberately creates no sovereign or administrative authority.
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  requested_name text;
begin
  requested_name := left(
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(trim(split_part(coalesce(new.email, ''), '@', 1)), ''),
      'New Member'
    ),
    60
  );

  insert into public.profiles(id, display_name)
  values (new.id, requested_name)
  on conflict (id) do nothing;

  insert into public.member_preferences(member_id)
  values (new.id)
  on conflict (member_id) do nothing;

  insert into public.member_titles(member_id, rank_code, title_code, title_gender, is_current)
  values (new.id, 'commoner', 'commoner', 'neutral', true)
  on conflict do nothing;

  insert into public.member_chambers(owner_id)
  values (new.id)
  on conflict (owner_id) do nothing;

  return new;
end;
$$;

-- One-time founder bootstrap. This is callable only by the server-side
-- service_role client after the HTTP endpoint verifies the bootstrap secret,
-- authenticated member identity, and exact sovereign signet.
create or replace function private.bootstrap_sovereign(p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $fn$
begin
  if p_member_id is null or not exists (
    select 1 from public.profiles p
    where p.id = p_member_id and p.account_status = 'ACTIVE'
  ) then
    raise exception using errcode = 'P0001', message = 'Active member profile not found.';
  end if;

  if exists (
    select 1 from public.authority_assignments aa
    where aa.authority_code = 'SOVEREIGN' and aa.revoked_at is null
  ) or exists (
    select 1 from public.member_titles mt
    where mt.rank_code = 'emperor' and mt.is_current = true
  ) then
    raise exception using errcode = 'P0001', message = 'Sovereign authority has already been initialized.';
  end if;

  update public.profiles
  set signet = 'NETHERWORLD DOMAIN EMPEROR'
  where id = p_member_id;

  update public.member_titles
  set is_current = false
  where member_id = p_member_id and is_current = true;

  insert into public.authority_assignments(
    member_id, authority_code, granted_by, reason
  )
  values (
    p_member_id, 'SOVEREIGN', p_member_id, 'One-time founder bootstrap'
  );

  insert into public.member_titles(
    member_id, rank_code, title_code, title_gender, is_current, granted_by, reason
  )
  values (
    p_member_id, 'emperor', 'emperor', 'male', true, p_member_id, 'One-time founder bootstrap'
  );
end;
$fn$;

revoke all on function private.bootstrap_sovereign(uuid) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.bootstrap_sovereign(uuid) to service_role;

-- Public Data API wrapper is invoker-only and executable solely by service_role.
create or replace function public.bootstrap_sovereign(p_member_id uuid)
returns void
language sql
security invoker
set search_path = pg_catalog
as $bootstrap_rpc$
  select private.bootstrap_sovereign(p_member_id);
$bootstrap_rpc$;

revoke all on function public.bootstrap_sovereign(uuid) from public, anon, authenticated;
grant execute on function public.bootstrap_sovereign(uuid) to service_role;

-- Title appointments and rank-capacity changes are Emperor-only operations.
-- These invoker functions remain subject to the sovereign-only RLS policies below.
create or replace function public.grant_member_title(
  p_member_id uuid,
  p_rank_code text,
  p_title_code text,
  p_title_gender text,
  p_reason text default null
)
returns void
language plpgsql
security invoker
set search_path = pg_catalog
as $nobility$
declare
  v_capacity_mode text;
  v_capacity integer;
  v_current_count integer;
begin
  if auth.uid() is null or not private.is_sovereign() then
    raise exception using errcode = '42501', message = 'Only the Emperor may grant a title.';
  end if;

  if p_rank_code = 'emperor' and not (p_title_code = 'empress' and p_title_gender = 'female') then
    raise exception using errcode = 'P0001', message = 'The Emperor title is permanent and may only be established through founder bootstrap.';
  end if;

  if p_rank_code <> 'emperor' and p_title_code = 'empress' then
    raise exception using errcode = 'P0001', message = 'The Empress title belongs to the imperial rank.';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_member_id and p.account_status = 'ACTIVE'
  ) then
    raise exception using errcode = 'P0001', message = 'The target must be an active member.';
  end if;

  if not exists (
    select 1 from public.nobility_titles nt
    where nt.title_code = p_title_code
      and nt.rank_code = p_rank_code
      and nt.title_gender = p_title_gender
      and nt.enabled = true
  ) then
    raise exception using errcode = 'P0001', message = 'The selected title does not match the selected rank and title variant.';
  end if;

  if exists (
    select 1 from public.member_titles mt
    where mt.member_id = p_member_id
      and mt.is_current = true
      and mt.rank_code = p_rank_code
      and mt.title_code = p_title_code
  ) then
    return;
  end if;

  select rc.capacity_mode, rc.capacity
    into v_capacity_mode, v_capacity
  from public.rank_capacities rc
  where rc.rank_code = p_rank_code
    and rc.title_gender = p_title_gender
    and rc.enabled = true
  for update;

  if not found or v_capacity_mode = 'UNCONFIGURED' then
    raise exception using errcode = 'P0001', message = 'The capacity for this title variant has not been configured.';
  end if;

  if v_capacity_mode = 'LIMITED' then
    select count(*)::integer into v_current_count
    from public.member_titles mt
    where mt.rank_code = p_rank_code
      and mt.title_gender = p_title_gender
      and mt.is_current = true
      and mt.member_id <> p_member_id;

    if v_current_count >= v_capacity then
      raise exception using errcode = 'P0001', message = 'The configured capacity for this title has been reached.';
    end if;
  end if;

  if exists (
    select 1 from public.member_titles mt
    where mt.member_id = p_member_id
      and mt.is_current = true
      and mt.rank_code = 'emperor'
  ) then
    raise exception using errcode = 'P0001', message = 'The Emperor title cannot be replaced or demoted.';
  end if;

  update public.member_titles
  set is_current = false
  where member_id = p_member_id and is_current = true;

  insert into public.member_titles(
    member_id, rank_code, title_code, title_gender, is_current, granted_by, reason
  )
  values (
    p_member_id, p_rank_code, p_title_code, p_title_gender, true,
    auth.uid(), nullif(left(trim(coalesce(p_reason, '')), 500), '')
  );
end;
$nobility$;

revoke all on function public.grant_member_title(uuid,text,text,text,text) from public, anon;
grant execute on function public.grant_member_title(uuid,text,text,text,text) to authenticated;

create or replace function public.configure_rank_capacity(
  p_rank_code text,
  p_title_gender text,
  p_capacity_mode text,
  p_capacity integer default null,
  p_enabled boolean default true
)
returns void
language plpgsql
security invoker
set search_path = pg_catalog
as $capacity$
declare
  v_current_count integer;
begin
  if auth.uid() is null or not private.is_sovereign() then
    raise exception using errcode = '42501', message = 'Only the Emperor may configure nobility capacity.';
  end if;

  if p_title_gender not in ('male','female','neutral')
     or p_capacity_mode not in ('LIMITED','UNLIMITED','UNCONFIGURED') then
    raise exception using errcode = 'P0001', message = 'Invalid title capacity configuration.';
  end if;

  if p_capacity_mode = 'LIMITED' and (p_capacity is null or p_capacity < 0) then
    raise exception using errcode = 'P0001', message = 'A limited capacity requires a non-negative number.';
  end if;

  if p_capacity_mode <> 'LIMITED' and p_capacity is not null then
    raise exception using errcode = 'P0001', message = 'Unlimited and unconfigured capacities do not take a numeric limit.';
  end if;

  if p_rank_code = 'emperor' and p_title_gender = 'male'
     and not (p_capacity_mode = 'LIMITED' and p_capacity = 1 and p_enabled) then
    raise exception using errcode = 'P0001', message = 'The Emperor capacity must remain enabled and permanently equal to one.';
  end if;

  if p_rank_code = 'emperor' and p_title_gender = 'female'
     and p_capacity_mode not in ('LIMITED','UNCONFIGURED') then
    raise exception using errcode = 'P0001', message = 'The Empress title may be configured as one appointment or left unconfigured.';
  end if;

  if p_rank_code = 'emperor' and p_title_gender = 'female'
     and p_capacity_mode = 'LIMITED' and p_capacity <> 1 then
    raise exception using errcode = 'P0001', message = 'The Empress title capacity may be one appointment.';
  end if;

  if p_capacity_mode = 'LIMITED' then
    select count(*)::integer into v_current_count
    from public.member_titles mt
    where mt.rank_code = p_rank_code
      and mt.title_gender = p_title_gender
      and mt.is_current = true;

    if p_capacity < v_current_count then
      raise exception using errcode = 'P0001', message = 'Capacity cannot be reduced below the number of current title holders.';
    end if;
  end if;

  update public.rank_capacities
  set capacity_mode = p_capacity_mode,
      capacity = p_capacity,
      enabled = p_enabled,
      updated_at = pg_catalog.now()
  where rank_code = p_rank_code
    and title_gender = p_title_gender;

  if not found then
    raise exception using errcode = 'P0001', message = 'The rank and title variant do not have a capacity record.';
  end if;
end;
$capacity$;

revoke all on function public.configure_rank_capacity(text,text,text,integer,boolean) from public, anon;
grant execute on function public.configure_rank_capacity(text,text,text,integer,boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- TIMESTAMP TRIGGERS AND AUTH USER PROVISIONING
-- ---------------------------------------------------------------------------

drop trigger if exists profiles_set_updated_at on public.profiles;
create or replace function private.protect_emperor_account_status()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $emperor_guard$
begin
  if new.account_status is distinct from old.account_status
     and exists (
       select 1 from public.member_titles mt
       where mt.member_id = old.id
         and mt.rank_code = 'emperor'
         and mt.title_gender = 'male'
         and mt.is_current = true
     ) then
    raise exception using errcode = '42501', message = 'The permanent Emperor account cannot be suspended or banned.';
  end if;
  return new;
end;
$emperor_guard$;

drop trigger if exists profiles_protect_emperor_status on public.profiles;
create trigger profiles_protect_emperor_status
before update of account_status on public.profiles
for each row execute function private.protect_emperor_account_status();

create trigger profiles_set_updated_at before update on public.profiles
for each row execute function private.set_updated_at();

drop trigger if exists atmosphere_settings_set_updated_at on public.atmosphere_settings;
create trigger atmosphere_settings_set_updated_at before update on public.atmosphere_settings
for each row execute function private.set_updated_at();

drop trigger if exists preferences_set_updated_at on public.member_preferences;
create trigger preferences_set_updated_at before update on public.member_preferences
for each row execute function private.set_updated_at();
create or replace function private.enforce_member_title_integrity()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $title_guard$
declare
  v_capacity_mode text;
  v_capacity integer;
  v_current_count integer;
begin
  if tg_op = 'UPDATE'
     and old.rank_code = 'emperor'
     and old.title_gender = 'male'
     and old.is_current then
    raise exception using errcode = '42501', message = 'The permanent Emperor title cannot be modified or revoked.';
  end if;

  if tg_op = 'DELETE'
     and old.rank_code = 'emperor'
     and old.title_gender = 'male'
     and old.is_current then
    raise exception using errcode = '42501', message = 'The permanent Emperor title cannot be deleted.';
  end if;

  if tg_op = 'INSERT'
     and new.rank_code = 'emperor'
     and new.title_gender = 'male'
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'The Emperor title may only be established by the one-time server bootstrap.';
  end if;

  if tg_op <> 'DELETE' and new.is_current then
    if not exists (
      select 1 from public.profiles p
      where p.id = new.member_id and p.account_status = 'ACTIVE'
    ) then
      raise exception using errcode = 'P0001', message = 'A current title may only belong to an active member.';
    end if;

    if not exists (
      select 1 from public.nobility_titles nt
      where nt.title_code = new.title_code
        and nt.rank_code = new.rank_code
        and nt.title_gender = new.title_gender
        and nt.enabled = true
    ) then
      raise exception using errcode = 'P0001', message = 'The selected title variant is disabled or invalid.';
    end if;

    select rc.capacity_mode, rc.capacity
      into v_capacity_mode, v_capacity
    from public.rank_capacities rc
    where rc.rank_code = new.rank_code
      and rc.title_gender = new.title_gender
      and rc.enabled = true;

    if not found or v_capacity_mode = 'UNCONFIGURED' then
      raise exception using errcode = 'P0001', message = 'This title variant is not configured for appointment.';
    end if;

    if v_capacity_mode = 'LIMITED' then
      select count(*)::integer into v_current_count
      from public.member_titles mt
      where mt.rank_code = new.rank_code
        and mt.title_gender = new.title_gender
        and mt.is_current = true
        and mt.member_id <> new.member_id;

      if v_current_count >= v_capacity then
        raise exception using errcode = 'P0001', message = 'The configured title capacity has been reached.';
      end if;
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$title_guard$;

revoke all on function private.enforce_member_title_integrity() from public, anon, authenticated;

drop trigger if exists member_titles_integrity_guard on public.member_titles;
create trigger member_titles_integrity_guard
before insert or update or delete on public.member_titles
for each row execute function private.enforce_member_title_integrity();


drop trigger if exists chambers_set_updated_at on public.member_chambers;
create trigger chambers_set_updated_at before update on public.member_chambers
for each row execute function private.set_updated_at();

drop trigger if exists media_assets_set_updated_at on public.media_assets;
create trigger media_assets_set_updated_at before update on public.media_assets
for each row execute function private.set_updated_at();

drop trigger if exists community_spaces_set_updated_at on public.community_spaces;
create trigger community_spaces_set_updated_at before update on public.community_spaces
for each row execute function private.set_updated_at();

drop trigger if exists community_posts_set_updated_at on public.community_posts;
create trigger community_posts_set_updated_at before update on public.community_posts
for each row execute function private.set_updated_at();

drop trigger if exists community_comments_set_updated_at on public.community_comments;
create trigger community_comments_set_updated_at before update on public.community_comments
for each row execute function private.set_updated_at();

drop trigger if exists announcements_set_updated_at on public.announcements;
create trigger announcements_set_updated_at before update on public.announcements
for each row execute function private.set_updated_at();

drop trigger if exists oracle_configuration_set_updated_at on public.oracle_configuration;
create trigger oracle_configuration_set_updated_at before update on public.oracle_configuration
for each row execute function private.set_updated_at();

drop trigger if exists oracle_entries_set_updated_at on public.oracle_entries;
create trigger oracle_entries_set_updated_at before update on public.oracle_entries
for each row execute function private.set_updated_at();

drop trigger if exists family_connections_set_updated_at on public.family_connections;
create trigger family_connections_set_updated_at before update on public.family_connections
for each row execute function private.set_updated_at();

drop trigger if exists netherworld_create_member_records on auth.users;
drop trigger if exists netherworld_create_member_records on auth.users;
drop trigger if exists on_auth_user_created_netheworld on auth.users;
create trigger netherworld_create_member_records
after insert on auth.users
for each row execute function private.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- STATIC SEED DATA
-- ---------------------------------------------------------------------------

insert into public.world_floors(floor_code, display_name, floor_order, description)
values
  ('ENTRANCE','The Outer Gate',0,'The only exterior-facing threshold of the castle.'),
  ('BASEMENT','The Chamber of Souls',1,'Private member identity, personal archive and chamber level.'),
  ('FIRST','The Grand Hall',2,'Public reception, lower nobility, Oracle and community spaces.'),
  ('SECOND','The Gallery Wing',3,'The ten galleries and upper nobility chambers.'),
  ('THIRD','The Imperial Sanctum',4,'The sovereign level and restricted administration.')
on conflict (floor_code) do update set
  display_name=excluded.display_name,
  floor_order=excluded.floor_order,
  description=excluded.description;

insert into public.nobility_ranks
(rank_code,hierarchy_order,masculine_title,feminine_title,floor_code,is_sovereign_rank)
values
  ('emperor',1,'Emperor','Empress','THIRD',true),
  ('king',2,'King','Queen','SECOND',false),
  ('duke',3,'Duke','Duchess','SECOND',false),
  ('marquis',4,'Marquis','Marchioness','SECOND',false),
  ('count',5,'Count','Countess','FIRST',false),
  ('viscount',6,'Viscount','Viscountess','FIRST',false),
  ('baron',7,'Baron','Baroness','FIRST',false),
  ('commoner',8,'Commoner','Commoner','FIRST',false)
on conflict (rank_code) do update set
  hierarchy_order=excluded.hierarchy_order,
  masculine_title=excluded.masculine_title,
  feminine_title=excluded.feminine_title,
  floor_code=excluded.floor_code,
  is_sovereign_rank=excluded.is_sovereign_rank;

insert into public.nobility_titles(title_code,rank_code,title_gender,display_title)
values
  ('emperor','emperor','male','Emperor'),('empress','emperor','female','Empress'),
  ('king','king','male','King'),('queen','king','female','Queen'),
  ('duke','duke','male','Duke'),('duchess','duke','female','Duchess'),
  ('marquis','marquis','male','Marquis'),('marchioness','marquis','female','Marchioness'),
  ('count','count','male','Count'),('countess','count','female','Countess'),
  ('viscount','viscount','male','Viscount'),('viscountess','viscount','female','Viscountess'),
  ('baron','baron','male','Baron'),('baroness','baron','female','Baroness'),
  ('commoner','commoner','neutral','Commoner'),
  ('commoner_male','commoner','male','Commoner'),
  ('commoner_female','commoner','female','Commoner')
on conflict (title_code) do update set
  rank_code=excluded.rank_code,
  title_gender=excluded.title_gender,
  display_title=excluded.display_title;

insert into public.rank_capacities(rank_code,title_gender,capacity_mode,capacity,enabled)
values
  ('emperor','male','LIMITED',1,true),
  ('king','male','LIMITED',100,true),
  ('duke','male','LIMITED',250,true),
  ('marquis','male','LIMITED',500,true),
  ('count','male','LIMITED',1000,true),
  ('viscount','male','LIMITED',2500,true),
  ('baron','male','LIMITED',5000,true),
  ('commoner','male','UNLIMITED',null,true),
  ('emperor','female','LIMITED',1,true),
  ('king','female','LIMITED',100,true),
  ('duke','female','LIMITED',250,true),
  ('marquis','female','LIMITED',500,true),
  ('count','female','LIMITED',1000,true),
  ('viscount','female','LIMITED',2500,true),
  ('baron','female','LIMITED',5000,true),
  ('commoner','female','UNLIMITED',null,true),
  ('emperor','neutral','LIMITED',1,true),
  ('king','neutral','LIMITED',100,true),
  ('duke','neutral','LIMITED',250,true),
  ('marquis','neutral','LIMITED',500,true),
  ('count','neutral','LIMITED',1000,true),
  ('viscount','neutral','LIMITED',2500,true),
  ('baron','neutral','LIMITED',5000,true),
  ('commoner','neutral','UNLIMITED',null,true)
on conflict (rank_code,title_gender) do nothing;

insert into public.permission_catalog(permission_code,description,permission_group)
values
  ('ADMIN_USERS','Manage member accounts and profiles.','ADMINISTRATION'),
  ('ADMIN_GALLERY','Manage Gallery Wing content and collections.','ADMINISTRATION'),
  ('ADMIN_ORACLE','Manage Oracle settings and records.','ADMINISTRATION'),
  ('ADMIN_COMMUNITY','Manage community spaces and membership.','ADMINISTRATION'),
  ('ADMIN_CHAMBERS','Manage chamber access and chamber configuration.','ADMINISTRATION'),
  ('ADMIN_BROADCAST','Manage announcements and broadcasts.','ADMINISTRATION'),
  ('ADMIN_STATISTICS','View statistics and reporting.','ADMINISTRATION'),
  ('ADMIN_MODERATION','Review and moderate member activity.','ADMINISTRATION'),
  ('ADMIN_SYSTEM','Manage world configuration and system settings.','ADMINISTRATION')
on conflict (permission_code) do update set
  description=excluded.description,
  permission_group=excluded.permission_group;

insert into public.world_locations
(location_id,display_name,floor_code,access_class,location_kind)
values
('ENTRANCE_GATE','Dark Castle Gate','ENTRANCE','PUBLIC','threshold'),
('ENTRANCE_GATEHOUSE','Gatehouse','ENTRANCE','PUBLIC','hall'),
('ENTRANCE_SIGNET_PORTAL','Signet Portal','ENTRANCE','PUBLIC','threshold'),
('ENTRANCE_ENTRY_PORTAL','Realm Entry Portal','ENTRANCE','AUTHENTICATED','threshold'),
('ENTRANCE_GUEST_INFO','Guest Information','ENTRANCE','PUBLIC','hall'),
('ENTRANCE_ACCESS_GUIDANCE','Access Guidance','ENTRANCE','PUBLIC','hall'),
('BASEMENT_STAIR_LANDING','Basement Stair Landing','BASEMENT','AUTHENTICATED','corridor'),
('BASEMENT_MAIN_CORRIDOR','Chamber Corridor','BASEMENT','AUTHENTICATED','corridor'),
('BASEMENT_CHAMBER_OF_SOULS','Chamber of Souls','BASEMENT','OWNER','chamber'),
('BASEMENT_PERSONAL_ARCHIVE','Personal Archive','BASEMENT','OWNER','chamber'),
('BASEMENT_COLLECTION_CHAMBER','Collection Chamber','BASEMENT','OWNER','chamber'),
('BASEMENT_CHRONICLE_ROOM','Chronicle Room','BASEMENT','OWNER','chamber'),
('BASEMENT_CONNECTION_CHAMBER','Connection Chamber','BASEMENT','OWNER','chamber'),
('BASEMENT_PREFERENCE_ROOM','Preference Room','BASEMENT','OWNER','chamber'),
('BASEMENT_SECURITY_CHAMBER','Security Chamber','BASEMENT','OWNER','chamber'),
('FIRST_STAIR_LANDING','First Floor Stair Landing','FIRST','AUTHENTICATED','corridor'),
('FIRST_GRAND_HALL','Grand Hall','FIRST','AUTHENTICATED','hall'),
('FIRST_GUEST_HALL','Guest Hall','FIRST','PUBLIC','hall'),
('FIRST_CENTRAL_CORRIDOR','Central Corridor','FIRST','AUTHENTICATED','corridor'),
('FIRST_ROYAL_REGISTRY','Royal Registry','FIRST','PUBLIC','hall'),
('FIRST_ANNOUNCEMENT_HALL','Announcement Hall','FIRST','PUBLIC','hall'),
('FIRST_ORACLE_WALKWAY','Oracle Walkway','FIRST','AUTHENTICATED','corridor'),
('FIRST_ORACLE_CHAMBER','Oracle Chamber','FIRST','AUTHENTICATED','chamber'),
('FIRST_ORACLE_ARCHIVE','Oracle Archive','FIRST','PERMISSION','chamber'),
('FIRST_ENVOY_WALKWAY','Envoy Walkway','FIRST','AUTHENTICATED','corridor'),
('FIRST_ENVOY_RECEPTION','Envoy Reception','FIRST','AUTHENTICATED','hall'),
('FIRST_ENVOY_NOTICE_ROOM','Envoy Notice Room','FIRST','AUTHENTICATED','hall'),
('FIRST_COMMUNITY_HALL','Community Hall','FIRST','AUTHENTICATED','hall'),
('FIRST_COMMONS_CHAMBERS','Commons Chambers','FIRST','RANK_POLICY','chamber'),
('FIRST_BARON_CHAMBERS','Baron Chambers','FIRST','RANK_POLICY','chamber'),
('FIRST_VISCOUNT_CHAMBERS','Viscount Chambers','FIRST','RANK_POLICY','chamber'),
('FIRST_COUNT_CHAMBERS','Count Chambers','FIRST','RANK_POLICY','chamber'),
('SECOND_STAIR_LANDING','Second Floor Stair Landing','SECOND','AUTHENTICATED','corridor'),
('SECOND_CENTRAL_CORRIDOR','Second Floor Central Corridor','SECOND','AUTHENTICATED','corridor'),
('SECOND_GALLERY_ENTRANCE','Gallery Entrance','SECOND','AUTHENTICATED','threshold'),
('SECOND_GALLERY_CONCOURSE','Gallery Concourse','SECOND','AUTHENTICATED','corridor'),
('SECOND_NOBLE_CORRIDOR','Noble Corridor','SECOND','AUTHENTICATED','corridor'),
('SECOND_GALLERY_OTM','OTM Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_OTN','OTN Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_CLEAVE','CLEAVE Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_TAPE','TAPE Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_STUFF','STUFF Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_MIX','MIX Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_HANDGAG','HANDGAG Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_BLINDFOLD','BLINDFOLD Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_OTHER','OTHER Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_HALL_OF_FAME','Hall of Fame','SECOND','AUTHENTICATED','gallery'),
('SECOND_MARQUIS_CHAMBERS','Marquisate Chambers','SECOND','RANK_POLICY','chamber'),
('SECOND_DUCAL_CHAMBERS','Ducal Chambers','SECOND','RANK_POLICY','chamber'),
('SECOND_ROYAL_CHAMBERS','Royal Chambers','SECOND','RANK_POLICY','chamber'),
('THIRD_STAIR_LANDING','Third Floor Stair Landing','THIRD','PERMISSION','corridor'),
('THIRD_IMPERIAL_ANTECHAMBER','Imperial Antechamber','THIRD','PERMISSION','hall'),
('THIRD_IMPERIAL_SANCTUM','Imperial Sanctum','THIRD','SOVEREIGN','chamber'),
('THIRD_IMPERIAL_CORRIDOR','Imperial Corridor','THIRD','PERMISSION','corridor'),
('THIRD_IMPERIAL_COUNCIL','Imperial Council','THIRD','SOVEREIGN','hall'),
('THIRD_IMPERIAL_CHAMBER','Imperial Chamber','THIRD','SOVEREIGN','chamber'),
('THIRD_EMPRESS_CHAMBER','Empress Chamber','THIRD','RANK_POLICY','chamber'),
('THIRD_DECREES','Decree Chamber','THIRD','PERMISSION','office'),
('THIRD_REALM_CONTROL','Realm Control','THIRD','PERMISSION','office'),
('THIRD_USER_REGISTRY','User Registry Office','THIRD','PERMISSION','office'),
('THIRD_NOBILITY_OFFICE','Nobility Office','THIRD','PERMISSION','office'),
('THIRD_CHAMBER_OFFICE','Chamber Office','THIRD','PERMISSION','office'),
('THIRD_GALLERY_OFFICE','Gallery Office','THIRD','PERMISSION','office'),
('THIRD_ORACLE_OFFICE','Oracle Office','THIRD','PERMISSION','office'),
('THIRD_COMMUNITY_OFFICE','Community Office','THIRD','PERMISSION','office'),
('THIRD_BROADCAST_OFFICE','Broadcast Office','THIRD','PERMISSION','office'),
('THIRD_STATISTICS_OFFICE','Statistics Office','THIRD','PERMISSION','office'),
('THIRD_SECURITY_OFFICE','Security Office','THIRD','PERMISSION','office'),
('THIRD_SYSTEM_ATELIER','System Atelier','THIRD','PERMISSION','office'),
('THIRD_REALM_CONTROL_CONSOLE','Realm Control Console','THIRD','PERMISSION','office'),
('THIRD_NOBILITY_CAPACITY_ROOM','Nobility Capacity Room','THIRD','PERMISSION','office'),
('THIRD_NOBILITY_APPOINTMENT_ROOM','Nobility Appointment Room','THIRD','PERMISSION','office'),
('THIRD_MODERATION_REVIEW_ROOM','Moderation Review Room','THIRD','PERMISSION','office'),
('THIRD_AUDIT_ARCHIVE','Audit Archive','THIRD','PERMISSION','office'),
('THIRD_ATMOSPHERE_CONTROL','Atmosphere Control','THIRD','PERMISSION','office')
on conflict (location_id) do update set
  display_name=excluded.display_name,
  floor_code=excluded.floor_code,
  access_class=excluded.access_class,
  location_kind=excluded.location_kind;

insert into public.world_doors(door_id,presentation_state)
values
('DOOR_OUTER_GATE','CLOSED'),
('DOOR_SIGNET_THRESHOLD','CLOSED'),
('DOOR_REALM_ENTRY','CLOSED'),
('DOOR_GUEST_INFO','CLOSED'),
('DOOR_ACCESS_GUIDANCE','CLOSED'),
('DOOR_GRAND_HALL','CLOSED'),
('DOOR_GUEST_HALL','CLOSED'),
('DOOR_FIRST_CENTRAL','CLOSED'),
('DOOR_REGISTRY','CLOSED'),
('DOOR_ANNOUNCEMENTS','CLOSED'),
('DOOR_ORACLE_WALKWAY','CLOSED'),
('DOOR_ORACLE_CHAMBER','CLOSED'),
('DOOR_ORACLE_ARCHIVE','CLOSED'),
('DOOR_ENVOY_WALKWAY','CLOSED'),
('DOOR_ENVOY_RECEPTION','CLOSED'),
('DOOR_ENVOY_NOTICES','CLOSED'),
('DOOR_COMMUNITY_HALL','CLOSED'),
('DOOR_COMMONS','CLOSED'),
('DOOR_BARON','CLOSED'),
('DOOR_VISCOUNT','CLOSED'),
('DOOR_COUNT','CLOSED'),
('DOOR_BASEMENT_STAIR','CLOSED'),
('DOOR_BASEMENT_CORRIDOR','CLOSED'),
('DOOR_CHAMBER_OF_SOULS','CLOSED'),
('DOOR_PERSONAL_ARCHIVE','CLOSED'),
('DOOR_COLLECTIONS','CLOSED'),
('DOOR_CHRONICLE','CLOSED'),
('DOOR_CONNECTIONS','CLOSED'),
('DOOR_PREFERENCES','CLOSED'),
('DOOR_PERSONAL_SECURITY','CLOSED'),
('DOOR_SECOND_FLOOR_STAIR','CLOSED'),
('DOOR_SECOND_CENTRAL','CLOSED'),
('DOOR_GALLERY_WING','CLOSED'),
('DOOR_GALLERY_CONCOURSE','CLOSED'),
('DOOR_NOBLE_CORRIDOR','CLOSED'),
('DOOR_MARQUIS','CLOSED'),
('DOOR_DUCAL','CLOSED'),
('DOOR_ROYAL','CLOSED'),
('DOOR_IMPERIAL_STAIR','CLOSED'),
('DOOR_IMPERIAL_ANTECHAMBER','CLOSED'),
('DOOR_IMPERIAL_SANCTUM','CLOSED'),
('DOOR_IMPERIAL_COUNCIL','CLOSED'),
('DOOR_IMPERIAL_CHAMBER','CLOSED'),
('DOOR_EMPRESS_CHAMBER','CLOSED'),
('DOOR_DECREES','CLOSED'),
('DOOR_REALM_CONTROL','CLOSED'),
('DOOR_USER_REGISTRY','CLOSED'),
('DOOR_NOBILITY_OFFICE','CLOSED'),
('DOOR_CHAMBER_OFFICE','CLOSED'),
('DOOR_GALLERY_OFFICE','CLOSED'),
('DOOR_ORACLE_OFFICE','CLOSED'),
('DOOR_COMMUNITY_OFFICE','CLOSED'),
('DOOR_BROADCAST_OFFICE','CLOSED'),
('DOOR_STATISTICS_OFFICE','CLOSED'),
('DOOR_SECURITY_OFFICE','CLOSED'),
('DOOR_SYSTEM_ATELIER','CLOSED'),
('DOOR_FIRST_STAIR','CLOSED'),
('DOOR_GALLERY_OTM','CLOSED'),
('DOOR_GALLERY_OTN','CLOSED'),
('DOOR_GALLERY_CLEAVE','CLOSED'),
('DOOR_GALLERY_TAPE','CLOSED'),
('DOOR_GALLERY_STUFF','CLOSED'),
('DOOR_GALLERY_MIX','CLOSED'),
('DOOR_GALLERY_HANDGAG','CLOSED'),
('DOOR_GALLERY_BLINDFOLD','CLOSED'),
('DOOR_GALLERY_OTHER','CLOSED'),
('DOOR_GALLERY_HALL_OF_FAME','CLOSED'),
('DOOR_IMPERIAL_CORRIDOR','CLOSED'),
('DOOR_REALM_CONTROL_CONSOLE','CLOSED'),
('DOOR_NOBILITY_CAPACITY','CLOSED'),
('DOOR_NOBILITY_APPOINTMENT','CLOSED'),
('DOOR_MODERATION_REVIEW','CLOSED'),
('DOOR_AUDIT_ARCHIVE','CLOSED'),
('DOOR_ATMOSPHERE_CONTROL','CLOSED')
on conflict (door_id) do nothing;

insert into public.world_connections
(connection_id,from_location_id,to_location_id,door_id,movement_kind,transition_mode,two_way)
values
('GATE_TO_GATEHOUSE','ENTRANCE_GATE','ENTRANCE_GATEHOUSE','DOOR_OUTER_GATE','DOOR','CINEMATIC',true),
('GATEHOUSE_TO_SIGNET','ENTRANCE_GATEHOUSE','ENTRANCE_SIGNET_PORTAL','DOOR_SIGNET_THRESHOLD','WALK','BOTH',true),
('SIGNET_TO_ENTRY','ENTRANCE_SIGNET_PORTAL','ENTRANCE_ENTRY_PORTAL','DOOR_REALM_ENTRY','DOOR','CINEMATIC',false),
('GATEHOUSE_TO_GUEST_INFO','ENTRANCE_GATEHOUSE','ENTRANCE_GUEST_INFO','DOOR_GUEST_INFO','DOOR','BOTH',true),
('GATEHOUSE_TO_GUIDANCE','ENTRANCE_GATEHOUSE','ENTRANCE_ACCESS_GUIDANCE','DOOR_ACCESS_GUIDANCE','DOOR','BOTH',true),
('ENTRY_TO_GRAND_HALL','ENTRANCE_ENTRY_PORTAL','FIRST_GRAND_HALL','DOOR_GRAND_HALL','DOOR','CINEMATIC',false),
('GRAND_TO_GUEST_HALL','FIRST_GRAND_HALL','FIRST_GUEST_HALL','DOOR_GUEST_HALL','WALK','BOTH',true),
('GRAND_TO_CENTRAL','FIRST_GRAND_HALL','FIRST_CENTRAL_CORRIDOR','DOOR_FIRST_CENTRAL','WALK','BOTH',true),
('GRAND_TO_REGISTRY','FIRST_GRAND_HALL','FIRST_ROYAL_REGISTRY','DOOR_REGISTRY','DOOR','BOTH',true),
('GRAND_TO_ANNOUNCEMENTS','FIRST_GRAND_HALL','FIRST_ANNOUNCEMENT_HALL','DOOR_ANNOUNCEMENTS','DOOR','BOTH',true),
('CENTRAL_TO_ORACLE','FIRST_CENTRAL_CORRIDOR','FIRST_ORACLE_WALKWAY','DOOR_ORACLE_WALKWAY','WALK','BOTH',true),
('ORACLE_TO_CHAMBER','FIRST_ORACLE_WALKWAY','FIRST_ORACLE_CHAMBER','DOOR_ORACLE_CHAMBER','DOOR','BOTH',true),
('ORACLE_TO_ARCHIVE','FIRST_ORACLE_CHAMBER','FIRST_ORACLE_ARCHIVE','DOOR_ORACLE_ARCHIVE','DOOR','BOTH',true),
('CENTRAL_TO_ENVOY','FIRST_CENTRAL_CORRIDOR','FIRST_ENVOY_WALKWAY','DOOR_ENVOY_WALKWAY','WALK','BOTH',true),
('ENVOY_TO_RECEPTION','FIRST_ENVOY_WALKWAY','FIRST_ENVOY_RECEPTION','DOOR_ENVOY_RECEPTION','DOOR','BOTH',true),
('ENVOY_TO_NOTICES','FIRST_ENVOY_WALKWAY','FIRST_ENVOY_NOTICE_ROOM','DOOR_ENVOY_NOTICES','DOOR','BOTH',true),
('CENTRAL_TO_COMMUNITY','FIRST_CENTRAL_CORRIDOR','FIRST_COMMUNITY_HALL','DOOR_COMMUNITY_HALL','DOOR','BOTH',true),
('CENTRAL_TO_COMMONS','FIRST_CENTRAL_CORRIDOR','FIRST_COMMONS_CHAMBERS','DOOR_COMMONS','DOOR','BOTH',true),
('CENTRAL_TO_BARON','FIRST_CENTRAL_CORRIDOR','FIRST_BARON_CHAMBERS','DOOR_BARON','DOOR','BOTH',true),
('CENTRAL_TO_VISCOUNT','FIRST_CENTRAL_CORRIDOR','FIRST_VISCOUNT_CHAMBERS','DOOR_VISCOUNT','DOOR','BOTH',true),
('CENTRAL_TO_COUNT','FIRST_CENTRAL_CORRIDOR','FIRST_COUNT_CHAMBERS','DOOR_COUNT','DOOR','BOTH',true),
('FIRST_TO_BASEMENT','FIRST_STAIR_LANDING','BASEMENT_STAIR_LANDING','DOOR_BASEMENT_STAIR','STAIRS','BOTH',true),
('BASEMENT_TO_CORRIDOR','BASEMENT_STAIR_LANDING','BASEMENT_MAIN_CORRIDOR','DOOR_BASEMENT_CORRIDOR','WALK','BOTH',true),
('BASEMENT_TO_SOULS','BASEMENT_MAIN_CORRIDOR','BASEMENT_CHAMBER_OF_SOULS','DOOR_CHAMBER_OF_SOULS','DOOR','BOTH',true),
('BASEMENT_TO_ARCHIVE','BASEMENT_MAIN_CORRIDOR','BASEMENT_PERSONAL_ARCHIVE','DOOR_PERSONAL_ARCHIVE','DOOR','BOTH',true),
('BASEMENT_TO_COLLECTIONS','BASEMENT_MAIN_CORRIDOR','BASEMENT_COLLECTION_CHAMBER','DOOR_COLLECTIONS','DOOR','BOTH',true),
('BASEMENT_TO_CHRONICLE','BASEMENT_MAIN_CORRIDOR','BASEMENT_CHRONICLE_ROOM','DOOR_CHRONICLE','DOOR','BOTH',true),
('BASEMENT_TO_CONNECTIONS','BASEMENT_MAIN_CORRIDOR','BASEMENT_CONNECTION_CHAMBER','DOOR_CONNECTIONS','DOOR','BOTH',true),
('BASEMENT_TO_PREFERENCES','BASEMENT_MAIN_CORRIDOR','BASEMENT_PREFERENCE_ROOM','DOOR_PREFERENCES','DOOR','BOTH',true),
('BASEMENT_TO_SECURITY','BASEMENT_MAIN_CORRIDOR','BASEMENT_SECURITY_CHAMBER','DOOR_PERSONAL_SECURITY','DOOR','BOTH',true),
('FIRST_TO_SECOND','FIRST_STAIR_LANDING','SECOND_STAIR_LANDING','DOOR_SECOND_FLOOR_STAIR','STAIRS','BOTH',true),
('SECOND_TO_CENTRAL','SECOND_STAIR_LANDING','SECOND_CENTRAL_CORRIDOR','DOOR_SECOND_CENTRAL','WALK','BOTH',true),
('SECOND_TO_GALLERY_ENTRANCE','SECOND_CENTRAL_CORRIDOR','SECOND_GALLERY_ENTRANCE','DOOR_GALLERY_WING','DOOR','CINEMATIC',true),
('GALLERY_ENTRANCE_TO_CONCOURSE','SECOND_GALLERY_ENTRANCE','SECOND_GALLERY_CONCOURSE','DOOR_GALLERY_CONCOURSE','WALK','BOTH',true),
('GALLERY_TO_NOBLE','SECOND_CENTRAL_CORRIDOR','SECOND_NOBLE_CORRIDOR','DOOR_NOBLE_CORRIDOR','WALK','BOTH',true),
('NOBLE_TO_MARQUIS','SECOND_NOBLE_CORRIDOR','SECOND_MARQUIS_CHAMBERS','DOOR_MARQUIS','DOOR','BOTH',true),
('NOBLE_TO_DUKE','SECOND_NOBLE_CORRIDOR','SECOND_DUCAL_CHAMBERS','DOOR_DUCAL','DOOR','BOTH',true),
('NOBLE_TO_ROYAL','SECOND_NOBLE_CORRIDOR','SECOND_ROYAL_CHAMBERS','DOOR_ROYAL','DOOR','CINEMATIC',true),
('SECOND_TO_THIRD','SECOND_STAIR_LANDING','THIRD_STAIR_LANDING','DOOR_IMPERIAL_STAIR','STAIRS','CINEMATIC',true),
('THIRD_TO_ANTECHAMBER','THIRD_STAIR_LANDING','THIRD_IMPERIAL_ANTECHAMBER','DOOR_IMPERIAL_ANTECHAMBER','DOOR','CINEMATIC',true),
('ANTECHAMBER_TO_SANCTUM','THIRD_IMPERIAL_ANTECHAMBER','THIRD_IMPERIAL_SANCTUM','DOOR_IMPERIAL_SANCTUM','DOOR','CINEMATIC',true),
('SANCTUM_TO_COUNCIL','THIRD_IMPERIAL_SANCTUM','THIRD_IMPERIAL_COUNCIL','DOOR_IMPERIAL_COUNCIL','DOOR','BOTH',true),
('SANCTUM_TO_CHAMBER','THIRD_IMPERIAL_SANCTUM','THIRD_IMPERIAL_CHAMBER','DOOR_IMPERIAL_CHAMBER','DOOR','CINEMATIC',true),
('IMPERIAL_TO_EMPRESS','THIRD_IMPERIAL_CORRIDOR','THIRD_EMPRESS_CHAMBER','DOOR_EMPRESS_CHAMBER','DOOR','CINEMATIC',true),
('THIRD_TO_DECREES','THIRD_IMPERIAL_CORRIDOR','THIRD_DECREES','DOOR_DECREES','DOOR','BOTH',true),
('THIRD_TO_REALM_CONTROL','THIRD_IMPERIAL_CORRIDOR','THIRD_REALM_CONTROL','DOOR_REALM_CONTROL','DOOR','BOTH',true),
('THIRD_TO_USER_REGISTRY','THIRD_IMPERIAL_CORRIDOR','THIRD_USER_REGISTRY','DOOR_USER_REGISTRY','DOOR','BOTH',true),
('THIRD_TO_NOBILITY','THIRD_IMPERIAL_CORRIDOR','THIRD_NOBILITY_OFFICE','DOOR_NOBILITY_OFFICE','DOOR','BOTH',true),
('THIRD_TO_CHAMBER_OFFICE','THIRD_IMPERIAL_CORRIDOR','THIRD_CHAMBER_OFFICE','DOOR_CHAMBER_OFFICE','DOOR','BOTH',true),
('THIRD_TO_GALLERY_OFFICE','THIRD_IMPERIAL_CORRIDOR','THIRD_GALLERY_OFFICE','DOOR_GALLERY_OFFICE','DOOR','BOTH',true),
('THIRD_TO_ORACLE_OFFICE','THIRD_IMPERIAL_CORRIDOR','THIRD_ORACLE_OFFICE','DOOR_ORACLE_OFFICE','DOOR','BOTH',true),
('THIRD_TO_COMMUNITY_OFFICE','THIRD_IMPERIAL_CORRIDOR','THIRD_COMMUNITY_OFFICE','DOOR_COMMUNITY_OFFICE','DOOR','BOTH',true),
('THIRD_TO_BROADCAST_OFFICE','THIRD_IMPERIAL_CORRIDOR','THIRD_BROADCAST_OFFICE','DOOR_BROADCAST_OFFICE','DOOR','BOTH',true),
('THIRD_TO_STATISTICS','THIRD_IMPERIAL_CORRIDOR','THIRD_STATISTICS_OFFICE','DOOR_STATISTICS_OFFICE','DOOR','BOTH',true),
('THIRD_TO_SECURITY_OFFICE','THIRD_IMPERIAL_CORRIDOR','THIRD_SECURITY_OFFICE','DOOR_SECURITY_OFFICE','DOOR','BOTH',true),
('THIRD_TO_SYSTEM_ATELIER','THIRD_IMPERIAL_CORRIDOR','THIRD_SYSTEM_ATELIER','DOOR_SYSTEM_ATELIER','DOOR','BOTH',true),
('GRAND_TO_FIRST_STAIR','FIRST_GRAND_HALL','FIRST_STAIR_LANDING','DOOR_FIRST_STAIR','STAIRS','BOTH',true),
('GALLERY_CONCOURSE_OTM','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_OTM','DOOR_GALLERY_OTM','DOOR','BOTH',true),
('GALLERY_CONCOURSE_OTN','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_OTN','DOOR_GALLERY_OTN','DOOR','BOTH',true),
('GALLERY_CONCOURSE_CLEAVE','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_CLEAVE','DOOR_GALLERY_CLEAVE','DOOR','BOTH',true),
('GALLERY_CONCOURSE_TAPE','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_TAPE','DOOR_GALLERY_TAPE','DOOR','BOTH',true),
('GALLERY_CONCOURSE_STUFF','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_STUFF','DOOR_GALLERY_STUFF','DOOR','BOTH',true),
('GALLERY_CONCOURSE_MIX','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_MIX','DOOR_GALLERY_MIX','DOOR','BOTH',true),
('GALLERY_CONCOURSE_HANDGAG','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_HANDGAG','DOOR_GALLERY_HANDGAG','DOOR','BOTH',true),
('GALLERY_CONCOURSE_BLINDFOLD','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_BLINDFOLD','DOOR_GALLERY_BLINDFOLD','DOOR','BOTH',true),
('GALLERY_CONCOURSE_OTHER','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_OTHER','DOOR_GALLERY_OTHER','DOOR','BOTH',true),
('GALLERY_CONCOURSE_HOF','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_HALL_OF_FAME','DOOR_GALLERY_HALL_OF_FAME','DOOR','CINEMATIC',true),
('ANTECHAMBER_TO_IMPERIAL_CORRIDOR','THIRD_IMPERIAL_ANTECHAMBER','THIRD_IMPERIAL_CORRIDOR','DOOR_IMPERIAL_CORRIDOR','WALK','BOTH',true),
('REALM_CONTROL_TO_CONSOLE','THIRD_REALM_CONTROL','THIRD_REALM_CONTROL_CONSOLE','DOOR_REALM_CONTROL_CONSOLE','DOOR','BOTH',true),
('NOBILITY_TO_CAPACITY','THIRD_NOBILITY_OFFICE','THIRD_NOBILITY_CAPACITY_ROOM','DOOR_NOBILITY_CAPACITY','DOOR','BOTH',true),
('NOBILITY_TO_APPOINTMENT','THIRD_NOBILITY_OFFICE','THIRD_NOBILITY_APPOINTMENT_ROOM','DOOR_NOBILITY_APPOINTMENT','DOOR','BOTH',true),
('SECURITY_TO_MODERATION','THIRD_SECURITY_OFFICE','THIRD_MODERATION_REVIEW_ROOM','DOOR_MODERATION_REVIEW','DOOR','BOTH',true),
('SECURITY_TO_AUDIT','THIRD_SECURITY_OFFICE','THIRD_AUDIT_ARCHIVE','DOOR_AUDIT_ARCHIVE','DOOR','BOTH',true),
('SYSTEM_TO_ATMOSPHERE','THIRD_SYSTEM_ATELIER','THIRD_ATMOSPHERE_CONTROL','DOOR_ATMOSPHERE_CONTROL','DOOR','BOTH',true)
on conflict (connection_id) do update set
  from_location_id=excluded.from_location_id,
  to_location_id=excluded.to_location_id,
  door_id=excluded.door_id,
  movement_kind=excluded.movement_kind,
  transition_mode=excluded.transition_mode,
  two_way=excluded.two_way;

insert into public.gallery_corridors
(location_id,display_name,primary_accent,secondary_accent,prestige,display_order)
values
('SECOND_GALLERY_OTM','OTM','#7A1C24','#FF4D5E','STANDARD',1),
('SECOND_GALLERY_OTN','OTN','#1E2952','#6C8CFF','STANDARD',2),
('SECOND_GALLERY_CLEAVE','CLEAVE','#7C3F11','#F59E0B','STANDARD',3),
('SECOND_GALLERY_TAPE','TAPE','#374151','#EAB308','STANDARD',4),
('SECOND_GALLERY_STUFF','STUFF','#14532D','#34D399','STANDARD',5),
('SECOND_GALLERY_MIX','MIX','#4C1D95','#C084FC','STANDARD',6),
('SECOND_GALLERY_HANDGAG','HANDGAG','#1F171A','#E11D48','STANDARD',7),
('SECOND_GALLERY_BLINDFOLD','BLINDFOLD','#0F172A','#FBBF24','STANDARD',8),
('SECOND_GALLERY_OTHER','OTHER','#134E4A','#2DD4BF','STANDARD',9),
('SECOND_GALLERY_HALL_OF_FAME','HALL OF FAME','#78350F','#FDE047','HIGHEST',10)
on conflict (location_id) do update set
  display_name=excluded.display_name,
  primary_accent=excluded.primary_accent,
  secondary_accent=excluded.secondary_accent,
  prestige=excluded.prestige,
  display_order=excluded.display_order;

-- Default community rooms are created once and remain editable by authorized administrators.
insert into public.community_spaces
  (location_id, slug, display_name, description, visibility_state, status)
values
  ('FIRST_COMMUNITY_HALL', 'community-hall', 'The Community Hall',
   'The central gathering space for resident discussion, introductions and shared notices.',
   'PUBLIC', 'ACTIVE'),
  ('FIRST_ENVOY_NOTICE_ROOM', 'envoy-notices', 'Envoy Notice Room',
   'Diplomatic notices, introductions and messages intended for the castle community.',
   'PUBLIC', 'ACTIVE')
on conflict (slug) do update set
  location_id = excluded.location_id,
  display_name = excluded.display_name,
  description = excluded.description,
  visibility_state = excluded.visibility_state,
  status = excluded.status;

insert into public.oracle_configuration (singleton, enabled, configuration)
values (true, true, '{"mode":"REFLECTIVE_GUIDANCE","missions_enabled":false,"tribute_enabled":false}'::jsonb)
on conflict (singleton) do nothing;

insert into public.atmosphere_settings (singleton)
values (true)
on conflict (singleton) do nothing;

create unique index if not exists npc_dialogue_npc_trigger_order_uidx
  on public.npc_dialogue(npc_id, trigger_code, display_order);

insert into public.npc_definitions (npc_code, display_name, role_code, location_id, active)
values
  ('GATEWARDEN', 'Captain Alaric', 'GATE_GUARD', 'ENTRANCE_GATEHOUSE', true),
  ('HOUSEKEEPER_MARA', 'Mara', 'HOUSEKEEPER', 'BASEMENT_MAIN_CORRIDOR', true),
  ('GRAND_HALL_GUIDE', 'Ilyan', 'GUIDE', 'FIRST_GRAND_HALL', true),
  ('ORACLE_ATTENDANT', 'Orin', 'ARCHIVE_ATTENDANT', 'FIRST_ORACLE_CHAMBER', true),
  ('ENVOY_ATTENDANT', 'Sera', 'CHAMBER_ATTENDANT', 'FIRST_ENVOY_RECEPTION', true),
  ('GALLERY_ATTENDANT', 'Aurel', 'GALLERY_ATTENDANT', 'SECOND_GALLERY_CONCOURSE', true),
  ('IMPERIAL_SENTRY', 'Veyra', 'SENTRY', 'THIRD_IMPERIAL_ANTECHAMBER', true),
  ('PERSONAL_ARCHIVIST', 'Edrin', 'ARCHIVE_ATTENDANT', 'BASEMENT_PERSONAL_ARCHIVE', true),
  ('CHAMBERMAID_ELARA', 'Elara', 'MAID', 'BASEMENT_CHAMBER_OF_SOULS', true),
  ('NOBLE_DOOR_ATTENDANT', 'Renn', 'DOOR_ATTENDANT', 'SECOND_NOBLE_CORRIDOR', true)
on conflict (npc_code) do update set
  display_name = excluded.display_name,
  role_code = excluded.role_code,
  location_id = excluded.location_id,
  active = excluded.active;

insert into public.npc_dialogue
  (npc_id, trigger_code, dialogue_text, required_access_class, display_order)
select nd.id, seed.trigger_code, seed.dialogue_text, 'PUBLIC', seed.display_order
from (values
  ('GATEWARDEN','GREETING','Welcome to the Gatehouse. I keep the outer threshold in order and can explain the formal route into the castle.',1),
  ('GATEWARDEN','FACILITIES','The Gatehouse provides guest information, access guidance and the Signet Portal. Registration and account matters are handled at the Portal.',2),
  ('GATEWARDEN','ACCESS','A signet confirms identity, not rank or authority. I cannot grant passage to a restricted chamber or alter anyone''s title.',3),
  ('HOUSEKEEPER_MARA','GREETING','You are welcome in the lower corridor. I keep the household passage in order and can help you find your own rooms.',1),
  ('HOUSEKEEPER_MARA','FACILITIES','The basement holds each resident''s private Chamber of Souls, personal archive, collections, chronicle, connections, preferences and security rooms.',2),
  ('GRAND_HALL_GUIDE','GREETING','Welcome to the Grand Hall. The castle''s public and resident routes gather around this great reception chamber.',1),
  ('GRAND_HALL_GUIDE','FACILITIES','The First Floor contains the Royal Registry, public announcements, Oracle Walkway, Envoy Walkway, Community Hall and lower noble chambers.',2),
  ('ORACLE_ATTENDANT','GREETING','The Oracle offers a quiet place for reflection and the preservation of personal thoughts. There are no trials or tribute here.',1),
  ('ORACLE_ATTENDANT','FACILITIES','You may choose a reflection prompt and preserve your response in your private Oracle archive. Only your signet can read those entries.',2),
  ('ENVOY_ATTENDANT','GREETING','The Envoy Walkway is a place for messages, introductions and civil exchange between residents.',1),
  ('ENVOY_ATTENDANT','FACILITIES','The notice room carries community messages. The Community Hall is the place for resident discussions and replies.',2),
  ('GALLERY_ATTENDANT','GREETING','Welcome to the Gallery Wing. Ten permanent corridors hold the castle''s curated collections.',1),
  ('GALLERY_ATTENDANT','FACILITIES','Each corridor has its own restrained visual identity. The Hall of Fame is the highest distinction and is reserved for its designated collection.',2),
  ('IMPERIAL_SENTRY','GREETING','This is the Imperial Antechamber. I maintain its threshold and follow the access rules established by the sovereign authority.',1),
  ('IMPERIAL_SENTRY','ACCESS','Imperial passage is never granted by title display alone. The relevant chamber and administrative permissions are checked by the castle itself.',2),
  ('PERSONAL_ARCHIVIST','GREETING','I attend the personal archive. Your saved records remain private to your own member identity.',1),
  ('PERSONAL_ARCHIVIST','FACILITIES','This archive preserves records and collections you choose to keep. It is not an inventory for loot or an exchange economy.',2),
  ('CHAMBERMAID_ELARA','GREETING','Welcome to your Chamber of Souls. I can help with the ordinary arrangements and comforts of your private rooms.',1),
  ('CHAMBERMAID_ELARA','FACILITIES','Your signet chamber contains your identity, personal archive, collections, chronicle, connections, preferences and account security.',2),
  ('NOBLE_DOOR_ATTENDANT','GREETING','I attend the noble corridor doors. I can explain the routes that your signet is currently permitted to open.',1),
  ('NOBLE_DOOR_ATTENDANT','ACCESS','A title may determine a rank-based route only where that chamber has configured such a policy. It does not grant unrelated permissions.',2)
) as seed(npc_code, trigger_code, dialogue_text, display_order)
join public.npc_definitions nd on nd.npc_code = seed.npc_code
on conflict (npc_id, trigger_code, display_order) do update set
  dialogue_text = excluded.dialogue_text,
  required_access_class = excluded.required_access_class,
  active = true;

-- ---------------------------------------------------------------------------
-- ROW LEVEL SECURITY: ENABLE ON EVERY PUBLIC TABLE
-- ---------------------------------------------------------------------------

do $$
declare
  t record;
begin
  for t in
    select tablename
    from pg_catalog.pg_tables
    where schemaname = 'public'
  loop
    execute pg_catalog.format('alter table public.%I enable row level security', t.tablename);
  end loop;
end;
$$;

-- Private helper function execution is granted only to authenticated callers.
revoke all on all functions in schema private from public, anon;
grant execute on function private.has_permission(text) to authenticated;
grant execute on function private.is_sovereign() to authenticated;
grant execute on function private.is_active_member() to authenticated;
grant execute on function private.owns_chamber(uuid) to authenticated;
grant execute on function private.can_access_chamber(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS POLICIES: PROFILES AND PERSONAL DATA
-- ---------------------------------------------------------------------------

drop policy if exists nobility_ranks_read on public.nobility_ranks;
create policy nobility_ranks_read on public.nobility_ranks
for select to anon, authenticated using (true);

drop policy if exists nobility_titles_read on public.nobility_titles;
create policy nobility_titles_read on public.nobility_titles
for select to anon, authenticated using (enabled = true);

drop policy if exists rank_capacities_read on public.rank_capacities;
create policy rank_capacities_read on public.rank_capacities
for select to anon, authenticated using (enabled = true);

drop policy if exists permission_catalog_read on public.permission_catalog;
create policy permission_catalog_read on public.permission_catalog
for select to authenticated using (true);



drop policy if exists profiles_public_read_anon on public.profiles;
create policy profiles_public_read_anon on public.profiles
for select to anon using (visibility_state = 'PUBLIC' and account_status = 'ACTIVE');

drop policy if exists profiles_member_read on public.profiles;
create policy profiles_member_read on public.profiles
for select to authenticated
using (
  id = (select auth.uid())
  or (
    (select private.is_active_member())
    and (
      visibility_state = 'PUBLIC'
      or (select private.has_permission('ADMIN_USERS'))
      or (select private.is_sovereign())
    )
  )
);

drop policy if exists profiles_admin_status_update on public.profiles;
drop policy if exists profiles_member_update on public.profiles;
drop policy if exists profiles_owner_or_admin_update on public.profiles;
create policy profiles_owner_or_admin_update on public.profiles
for update to authenticated
using (
  id = (select auth.uid())
  or (select private.has_permission('ADMIN_USERS'))
  or (select private.is_sovereign())
)
with check (
  id = (select auth.uid())
  or (select private.has_permission('ADMIN_USERS'))
  or (select private.is_sovereign())
);

drop policy if exists preferences_member_all on public.member_preferences;
create policy preferences_member_all on public.member_preferences
for all to authenticated
using (member_id = (select auth.uid()))
with check (member_id = (select auth.uid()));

drop policy if exists titles_public_read_anon on public.member_titles;
create policy titles_public_read_anon on public.member_titles
for select to anon
using (
  exists (
    select 1 from public.profiles p
    where p.id = member_titles.member_id and p.visibility_state = 'PUBLIC' and p.account_status = 'ACTIVE'
  )
);

drop policy if exists titles_member_read on public.member_titles;
create policy titles_member_read on public.member_titles
for select to authenticated
using (
  member_id = (select auth.uid())
  or exists (
    select 1 from public.profiles p
    where p.id = member_titles.member_id and p.visibility_state = 'PUBLIC'
  )
  or (select private.has_permission('ADMIN_USERS'))
  or (select private.is_sovereign())
);

drop policy if exists member_titles_sovereign_insert on public.member_titles;
create policy member_titles_sovereign_insert on public.member_titles
for insert to authenticated
with check ((select private.is_sovereign()));

drop policy if exists member_titles_sovereign_update on public.member_titles;
create policy member_titles_sovereign_update on public.member_titles
for update to authenticated
using ((select private.is_sovereign()))
with check ((select private.is_sovereign()));

drop policy if exists rank_capacities_sovereign_update on public.rank_capacities;
create policy rank_capacities_sovereign_update on public.rank_capacities
for update to authenticated
using ((select private.is_sovereign()))
with check ((select private.is_sovereign()));

drop policy if exists permissions_member_read on public.member_permissions;
create policy permissions_member_read on public.member_permissions
for select to authenticated
using (
  member_id = (select auth.uid())
  or (select private.has_permission('ADMIN_USERS'))
  or (select private.is_sovereign())
);

drop policy if exists member_permissions_sovereign_insert on public.member_permissions;
create policy member_permissions_sovereign_insert on public.member_permissions
for insert to authenticated
with check ((select private.is_sovereign()));

drop policy if exists member_permissions_sovereign_update on public.member_permissions;
create policy member_permissions_sovereign_update on public.member_permissions
for update to authenticated
using ((select private.is_sovereign()))
with check ((select private.is_sovereign()));

drop policy if exists authority_member_read on public.authority_assignments;
create policy authority_member_read on public.authority_assignments
for select to authenticated
using (
  member_id = (select auth.uid())
  or (select private.is_sovereign())
);

drop policy if exists rank_challenges_participant_read on public.rank_challenges;
create policy rank_challenges_participant_read on public.rank_challenges
for select to authenticated
using (
  challenger_id = (select auth.uid())
  or target_member_id = (select auth.uid())
  or (select private.is_sovereign())
);

drop policy if exists realm_settings_read on public.realm_settings;
create policy realm_settings_read on public.realm_settings
for select to authenticated using (true);

drop policy if exists atmosphere_settings_read on public.atmosphere_settings;
create policy atmosphere_settings_read on public.atmosphere_settings
for select to authenticated using (true);

drop policy if exists atmosphere_settings_admin_update on public.atmosphere_settings;
create policy atmosphere_settings_admin_update on public.atmosphere_settings
for update to authenticated
using ((select private.has_permission('ADMIN_SYSTEM')) or (select private.is_sovereign()))
with check ((select private.has_permission('ADMIN_SYSTEM')) or (select private.is_sovereign()));

drop policy if exists realm_settings_sovereign_update on public.realm_settings;
create policy realm_settings_sovereign_update on public.realm_settings
for update to authenticated
using ((select private.is_sovereign()))
with check ((select private.is_sovereign()));

-- ---------------------------------------------------------------------------
-- RLS POLICIES: STATIC WORLD AND GALLERY
-- ---------------------------------------------------------------------------

drop policy if exists world_floors_read on public.world_floors;
create policy world_floors_read on public.world_floors
for select to anon, authenticated using (true);

drop policy if exists world_locations_read on public.world_locations;
create policy world_locations_read on public.world_locations
for select to anon, authenticated using (is_active = true);

drop policy if exists world_connections_read on public.world_connections;
create policy world_connections_read on public.world_connections
for select to anon, authenticated using (is_active = true);

drop policy if exists world_doors_read on public.world_doors;
create policy world_doors_read on public.world_doors
for select to anon, authenticated using (true);

drop policy if exists gallery_corridors_read on public.gallery_corridors;
create policy gallery_corridors_read on public.gallery_corridors
for select to anon, authenticated using (true);

drop policy if exists gallery_items_read on public.gallery_items;
create policy gallery_items_read on public.gallery_items
for select to authenticated
using (visibility_state = 'PUBLIC' or (select private.has_permission('ADMIN_GALLERY')) or (select private.is_sovereign()));

drop policy if exists gallery_items_admin_insert on public.gallery_items;
create policy gallery_items_admin_insert on public.gallery_items
for insert to authenticated
with check (
  created_by = (select auth.uid())
  and ((select private.has_permission('ADMIN_GALLERY')) or (select private.is_sovereign()))
);

drop policy if exists gallery_items_admin_update on public.gallery_items;
create policy gallery_items_admin_update on public.gallery_items
for update to authenticated
using ((select private.has_permission('ADMIN_GALLERY')) or (select private.is_sovereign()))
with check ((select private.has_permission('ADMIN_GALLERY')) or (select private.is_sovereign()));

drop policy if exists gallery_items_admin_delete on public.gallery_items;
create policy gallery_items_admin_delete on public.gallery_items
for delete to authenticated
using ((select private.has_permission('ADMIN_GALLERY')) or (select private.is_sovereign()));

-- ---------------------------------------------------------------------------
-- RLS POLICIES: CHAMBERS AND MEDIA
-- ---------------------------------------------------------------------------

drop policy if exists member_chambers_read on public.member_chambers;
create policy member_chambers_read on public.member_chambers
for select to authenticated
using (
  visibility_state in ('PUBLIC','DISCOVERABLE_LOCKED')
  or owner_id = (select auth.uid())
  or (select private.can_access_chamber(id))
  or (select private.has_permission('ADMIN_CHAMBERS'))
  or (select private.is_sovereign())
);

drop policy if exists member_chambers_admin_update on public.member_chambers;
drop policy if exists member_chambers_owner_update on public.member_chambers;
drop policy if exists member_chambers_owner_or_admin_update on public.member_chambers;
create policy member_chambers_owner_or_admin_update on public.member_chambers
for update to authenticated
using (
  owner_id = (select auth.uid())
  or (select private.has_permission('ADMIN_CHAMBERS'))
  or (select private.is_sovereign())
)
with check (
  owner_id = (select auth.uid())
  or (select private.has_permission('ADMIN_CHAMBERS'))
  or (select private.is_sovereign())
);

drop policy if exists chamber_access_read on public.chamber_access;
create policy chamber_access_read on public.chamber_access
for select to authenticated
using (
  member_id = (select auth.uid())
  or (select private.owns_chamber(chamber_id))
  or (select private.has_permission('ADMIN_CHAMBERS'))
  or (select private.is_sovereign())
);

drop policy if exists chamber_access_owner_insert on public.chamber_access;
create policy chamber_access_owner_insert on public.chamber_access
for insert to authenticated
with check (
  granted_by = (select auth.uid())
  and (
    (select private.owns_chamber(chamber_id))
    or (select private.has_permission('ADMIN_CHAMBERS'))
    or (select private.is_sovereign())
  )
);

drop policy if exists chamber_access_owner_delete on public.chamber_access;
create policy chamber_access_owner_delete on public.chamber_access
for delete to authenticated
using (
  (select private.owns_chamber(chamber_id))
  or (select private.has_permission('ADMIN_CHAMBERS'))
  or (select private.is_sovereign())
);

drop policy if exists chamber_invitations_participant_read on public.chamber_invitations;
create policy chamber_invitations_participant_read on public.chamber_invitations
for select to authenticated
using (
  inviter_id = (select auth.uid())
  or invitee_id = (select auth.uid())
  or (select private.owns_chamber(chamber_id))
  or (select private.has_permission('ADMIN_CHAMBERS'))
  or (select private.is_sovereign())
);

drop policy if exists chamber_invitations_owner_insert on public.chamber_invitations;
create policy chamber_invitations_owner_insert on public.chamber_invitations
for insert to authenticated
with check (
  inviter_id = (select auth.uid())
  and (select private.owns_chamber(chamber_id))
  and exists (
    select 1 from public.member_chambers mc
    where mc.id = chamber_invitations.chamber_id
      and mc.invitation_policy <> 'CLOSED'
  )
);

drop policy if exists chamber_invitations_invitee_update on public.chamber_invitations;
create policy chamber_invitations_invitee_update on public.chamber_invitations
for update to authenticated
using (invitee_id = (select auth.uid()) and status = 'PENDING')
with check (invitee_id = (select auth.uid()) and status in ('ACCEPTED','DECLINED'));

drop policy if exists media_assets_read on public.media_assets;
create policy media_assets_read on public.media_assets
for select to anon
using (visibility_state = 'PUBLIC' and processing_state = 'READY');

drop policy if exists media_assets_member_read on public.media_assets;
create policy media_assets_member_read on public.media_assets
for select to authenticated
using (
  (visibility_state = 'PUBLIC' and processing_state = 'READY')
  or owner_id = (select auth.uid())
  or (select private.has_permission('ADMIN_GALLERY'))
  or (select private.is_sovereign())
);

drop policy if exists media_assets_owner_insert on public.media_assets;
create policy media_assets_owner_insert on public.media_assets
for insert to authenticated
with check (
  owner_id = (select auth.uid())
  and (
    storage_bucket <> 'castle-media'
    or (select private.has_permission('ADMIN_GALLERY'))
    or (select private.is_sovereign())
  )
);

drop policy if exists media_assets_owner_update on public.media_assets;
create policy media_assets_owner_update on public.media_assets
for update to authenticated
using (
  owner_id = (select auth.uid())
  and (
    storage_bucket <> 'castle-media'
    or (select private.has_permission('ADMIN_GALLERY'))
    or (select private.is_sovereign())
  )
)
with check (
  owner_id = (select auth.uid())
  and (
    storage_bucket <> 'castle-media'
    or (select private.has_permission('ADMIN_GALLERY'))
    or (select private.is_sovereign())
  )
);

-- ---------------------------------------------------------------------------
-- RLS POLICIES: COLLECTIONS AND ORACLE
-- ---------------------------------------------------------------------------

drop policy if exists collections_read on public.saved_collections;
create policy collections_read on public.saved_collections
for select to authenticated
using (owner_id = (select auth.uid()) or visibility_state = 'PUBLIC');

drop policy if exists collections_owner_insert on public.saved_collections;
create policy collections_owner_insert on public.saved_collections
for insert to authenticated
with check (owner_id = (select auth.uid()));

drop policy if exists collections_owner_update on public.saved_collections;
create policy collections_owner_update on public.saved_collections
for update to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

drop policy if exists collections_owner_delete on public.saved_collections;
create policy collections_owner_delete on public.saved_collections
for delete to authenticated
using (owner_id = (select auth.uid()));

drop policy if exists collection_items_read on public.collection_items;
create policy collection_items_read on public.collection_items
for select to authenticated
using (
  exists (
    select 1 from public.saved_collections sc
    where sc.id = collection_items.collection_id
      and (sc.owner_id = (select auth.uid()) or sc.visibility_state = 'PUBLIC')
  )
);

drop policy if exists collection_items_owner_insert on public.collection_items;
create policy collection_items_owner_insert on public.collection_items
for insert to authenticated
with check (
  exists (
    select 1 from public.saved_collections sc
    where sc.id = collection_items.collection_id and sc.owner_id = (select auth.uid())
  )
  and exists (
    select 1 from public.media_assets ma
    where ma.id = collection_items.media_asset_id
      and (ma.owner_id = (select auth.uid()) or ma.visibility_state = 'PUBLIC')
      and ma.processing_state = 'READY'
  )
);

drop policy if exists collection_items_owner_delete on public.collection_items;
create policy collection_items_owner_delete on public.collection_items
for delete to authenticated
using (
  exists (
    select 1 from public.saved_collections sc
    where sc.id = collection_items.collection_id and sc.owner_id = (select auth.uid())
  )
);

drop policy if exists oracle_configuration_read on public.oracle_configuration;
create policy oracle_configuration_read on public.oracle_configuration
for select to authenticated using (true);

drop policy if exists oracle_configuration_admin_update on public.oracle_configuration;
create policy oracle_configuration_admin_update on public.oracle_configuration
for update to authenticated
using ((select private.has_permission('ADMIN_ORACLE')) or (select private.is_sovereign()))
with check ((select private.has_permission('ADMIN_ORACLE')) or (select private.is_sovereign()));

drop policy if exists oracle_entries_owner_all on public.oracle_entries;
create policy oracle_entries_owner_all on public.oracle_entries
for all to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- RLS POLICIES: COMMUNITY
-- ---------------------------------------------------------------------------

drop policy if exists community_spaces_admin_insert on public.community_spaces;
create policy community_spaces_admin_insert on public.community_spaces
for insert to authenticated
with check (
  created_by = (select auth.uid())
  and ((select private.has_permission('ADMIN_COMMUNITY')) or (select private.is_sovereign()))
);

drop policy if exists community_spaces_admin_update on public.community_spaces;
create policy community_spaces_admin_update on public.community_spaces
for update to authenticated
using ((select private.has_permission('ADMIN_COMMUNITY')) or (select private.is_sovereign()))
with check ((select private.has_permission('ADMIN_COMMUNITY')) or (select private.is_sovereign()));

drop policy if exists community_spaces_admin_delete on public.community_spaces;
create policy community_spaces_admin_delete on public.community_spaces
for delete to authenticated
using ((select private.has_permission('ADMIN_COMMUNITY')) or (select private.is_sovereign()));

drop policy if exists community_memberships_admin_update on public.community_memberships;
create policy community_memberships_admin_update on public.community_memberships
for update to authenticated
using ((select private.has_permission('ADMIN_COMMUNITY')) or (select private.is_sovereign()))
with check ((select private.has_permission('ADMIN_COMMUNITY')) or (select private.is_sovereign()));

drop policy if exists community_memberships_admin_delete on public.community_memberships;
create policy community_memberships_admin_delete on public.community_memberships
for delete to authenticated
using ((select private.has_permission('ADMIN_COMMUNITY')) or (select private.is_sovereign()));



drop policy if exists community_spaces_read_anon on public.community_spaces;
create policy community_spaces_read_anon on public.community_spaces
for select to anon
using (visibility_state = 'PUBLIC' and status = 'ACTIVE');

drop policy if exists community_spaces_read_member on public.community_spaces;
create policy community_spaces_read_member on public.community_spaces
for select to authenticated
using (
  (visibility_state = 'PUBLIC' and status = 'ACTIVE')
  or exists (
    select 1 from public.community_memberships cm
    where cm.space_id = community_spaces.id
      and cm.member_id = (select auth.uid())
      and cm.status = 'ACTIVE'
  )
  or (select private.has_permission('ADMIN_COMMUNITY'))
  or (select private.is_sovereign())
);

drop policy if exists community_memberships_read on public.community_memberships;
create policy community_memberships_read on public.community_memberships
for select to authenticated
using (
  member_id = (select auth.uid())
  or (select private.has_permission('ADMIN_COMMUNITY'))
  or (select private.is_sovereign())
);

drop policy if exists community_memberships_join on public.community_memberships;
create policy community_memberships_join on public.community_memberships
for insert to authenticated
with check (
  member_id = (select auth.uid())
  and member_role = 'MEMBER'
  and status = 'ACTIVE'
  and exists (
    select 1 from public.community_spaces cs
    where cs.id = community_memberships.space_id
      and cs.visibility_state = 'PUBLIC'
      and cs.status = 'ACTIVE'
  )
);

drop policy if exists community_posts_read on public.community_posts;
create policy community_posts_read on public.community_posts
for select to authenticated
using (
  status = 'PUBLISHED'
  and exists (
    select 1 from public.community_spaces cs
    where cs.id = community_posts.space_id
      and cs.status = 'ACTIVE'
      and (
        cs.visibility_state = 'PUBLIC'
        or exists (
          select 1 from public.community_memberships cm
          where cm.space_id = cs.id and cm.member_id = (select auth.uid()) and cm.status = 'ACTIVE'
        )
      )
  )
  or author_id = (select auth.uid())
  or (select private.has_permission('ADMIN_COMMUNITY'))
  or (select private.is_sovereign())
);

drop policy if exists community_posts_member_insert on public.community_posts;
create policy community_posts_member_insert on public.community_posts
for insert to authenticated
with check (
  author_id = (select auth.uid())
  and exists (
    select 1 from public.community_memberships cm
    where cm.space_id = community_posts.space_id
      and cm.member_id = (select auth.uid())
      and cm.status = 'ACTIVE'
  )
);

drop policy if exists community_posts_author_update on public.community_posts;
drop policy if exists community_posts_moderator_update on public.community_posts;
drop policy if exists community_posts_author_or_moderator_update on public.community_posts;
create policy community_posts_author_or_moderator_update on public.community_posts
for update to authenticated
using (
  author_id = (select auth.uid())
  or (select private.has_permission('ADMIN_MODERATION'))
  or (select private.is_sovereign())
)
with check (
  author_id = (select auth.uid())
  or (select private.has_permission('ADMIN_MODERATION'))
  or (select private.is_sovereign())
);

drop policy if exists community_comments_read on public.community_comments;
create policy community_comments_read on public.community_comments
for select to authenticated
using (
  (
    status = 'PUBLISHED'
    and exists (
      select 1
      from public.community_posts cp
      join public.community_spaces cs on cs.id = cp.space_id
      where cp.id = community_comments.post_id
        and cp.status = 'PUBLISHED'
        and cs.status = 'ACTIVE'
        and (
          cs.visibility_state = 'PUBLIC'
          or exists (
            select 1 from public.community_memberships cm
            where cm.space_id = cs.id
              and cm.member_id = (select auth.uid())
              and cm.status = 'ACTIVE'
          )
        )
    )
  )
  or author_id = (select auth.uid())
  or (select private.has_permission('ADMIN_COMMUNITY'))
  or (select private.is_sovereign())
);

drop policy if exists community_comments_member_insert on public.community_comments;
create policy community_comments_member_insert on public.community_comments
for insert to authenticated
with check (
  author_id = (select auth.uid())
  and exists (
    select 1
    from public.community_posts cp
    join public.community_memberships cm on cm.space_id = cp.space_id
    where cp.id = community_comments.post_id
      and cp.status = 'PUBLISHED'
      and cm.member_id = (select auth.uid())
      and cm.status = 'ACTIVE'
  )
);

drop policy if exists community_comments_author_update on public.community_comments;
drop policy if exists community_comments_moderator_update on public.community_comments;
drop policy if exists community_comments_author_or_moderator_update on public.community_comments;
create policy community_comments_author_or_moderator_update on public.community_comments
for update to authenticated
using (
  author_id = (select auth.uid())
  or (select private.has_permission('ADMIN_MODERATION'))
  or (select private.is_sovereign())
)
with check (
  author_id = (select auth.uid())
  or (select private.has_permission('ADMIN_MODERATION'))
  or (select private.is_sovereign())
);

-- ---------------------------------------------------------------------------
-- RLS POLICIES: ANNOUNCEMENTS AND IMPERIAL DECREES
-- ---------------------------------------------------------------------------

drop policy if exists announcements_public_read_anon on public.announcements;
create policy announcements_public_read_anon on public.announcements
for select to anon
using (status = 'PUBLISHED' and audience = 'PUBLIC');

drop policy if exists announcements_member_read on public.announcements;
create policy announcements_member_read on public.announcements
for select to authenticated
using (
  status = 'PUBLISHED'
  and (audience = 'PUBLIC' or audience = 'AUTHENTICATED')
  or (select private.has_permission('ADMIN_BROADCAST'))
  or (select private.is_sovereign())
);

drop policy if exists announcements_admin_insert on public.announcements;
create policy announcements_admin_insert on public.announcements
for insert to authenticated
with check (
  created_by = (select auth.uid())
  and ((select private.has_permission('ADMIN_BROADCAST')) or (select private.is_sovereign()))
);

drop policy if exists announcements_admin_update on public.announcements;
create policy announcements_admin_update on public.announcements
for update to authenticated
using ((select private.has_permission('ADMIN_BROADCAST')) or (select private.is_sovereign()))
with check ((select private.has_permission('ADMIN_BROADCAST')) or (select private.is_sovereign()));

drop policy if exists decrees_public_read_anon on public.imperial_decrees;
create policy decrees_public_read_anon on public.imperial_decrees
for select to anon using (status = 'PUBLISHED');

drop policy if exists decrees_member_read on public.imperial_decrees;
create policy decrees_member_read on public.imperial_decrees
for select to authenticated
using (status = 'PUBLISHED' or (select private.is_sovereign()));

drop policy if exists decrees_sovereign_insert on public.imperial_decrees;
create policy decrees_sovereign_insert on public.imperial_decrees
for insert to authenticated
with check (
  actor_id = (select auth.uid())
  and (select private.is_sovereign())
);

drop policy if exists decrees_sovereign_update on public.imperial_decrees;
create policy decrees_sovereign_update on public.imperial_decrees
for update to authenticated
using ((select private.is_sovereign()))
with check ((select private.is_sovereign()));

-- ---------------------------------------------------------------------------
-- RLS POLICIES: NPC, FAMILY, MODERATION, AUDIT AND CHRONICLES
-- ---------------------------------------------------------------------------

drop policy if exists npc_definitions_admin_manage on public.npc_definitions;
drop policy if exists npc_definitions_admin_insert on public.npc_definitions;
create policy npc_definitions_admin_insert on public.npc_definitions
for insert to authenticated
with check ((select private.has_permission('ADMIN_SYSTEM')) or (select private.is_sovereign()));
drop policy if exists npc_definitions_admin_update on public.npc_definitions;
create policy npc_definitions_admin_update on public.npc_definitions
for update to authenticated
using ((select private.has_permission('ADMIN_SYSTEM')) or (select private.is_sovereign()))
with check ((select private.has_permission('ADMIN_SYSTEM')) or (select private.is_sovereign()));
drop policy if exists npc_definitions_admin_delete on public.npc_definitions;
create policy npc_definitions_admin_delete on public.npc_definitions
for delete to authenticated
using ((select private.has_permission('ADMIN_SYSTEM')) or (select private.is_sovereign()));

drop policy if exists npc_dialogue_admin_manage on public.npc_dialogue;
drop policy if exists npc_dialogue_admin_insert on public.npc_dialogue;
create policy npc_dialogue_admin_insert on public.npc_dialogue
for insert to authenticated
with check ((select private.has_permission('ADMIN_SYSTEM')) or (select private.is_sovereign()));
drop policy if exists npc_dialogue_admin_update on public.npc_dialogue;
create policy npc_dialogue_admin_update on public.npc_dialogue
for update to authenticated
using ((select private.has_permission('ADMIN_SYSTEM')) or (select private.is_sovereign()))
with check ((select private.has_permission('ADMIN_SYSTEM')) or (select private.is_sovereign()));
drop policy if exists npc_dialogue_admin_delete on public.npc_dialogue;
create policy npc_dialogue_admin_delete on public.npc_dialogue
for delete to authenticated
using ((select private.has_permission('ADMIN_SYSTEM')) or (select private.is_sovereign()));


drop policy if exists npc_definitions_read on public.npc_definitions;
create policy npc_definitions_read on public.npc_definitions
for select to anon, authenticated using (active = true);

drop policy if exists npc_dialogue_read on public.npc_dialogue;
create policy npc_dialogue_read on public.npc_dialogue
for select to anon, authenticated
using (active = true and exists (
  select 1 from public.npc_definitions nd where nd.id = npc_dialogue.npc_id and nd.active = true
));

drop policy if exists family_connections_participant_read on public.family_connections;
create policy family_connections_participant_read on public.family_connections
for select to authenticated
using (
  requester_id = (select auth.uid())
  or target_member_id = (select auth.uid())
);

drop policy if exists family_connections_request on public.family_connections;
create policy family_connections_request on public.family_connections
for insert to authenticated
with check (
  requester_id = (select auth.uid())
  and requester_id <> target_member_id
  and status = 'PENDING'
);

drop policy if exists family_connections_response on public.family_connections;
create policy family_connections_response on public.family_connections
for update to authenticated
using (
  target_member_id = (select auth.uid())
  and status = 'PENDING'
)
with check (
  target_member_id = (select auth.uid())
  and status in ('ACCEPTED','DECLINED')
);

drop policy if exists moderation_records_read on public.moderation_records;
create policy moderation_records_read on public.moderation_records
for select to authenticated
using (
  target_member_id = (select auth.uid())
  or (select private.has_permission('ADMIN_MODERATION'))
  or (select private.is_sovereign())
);

drop policy if exists moderation_records_admin_insert on public.moderation_records;
create policy moderation_records_admin_insert on public.moderation_records
for insert to authenticated
with check (
  moderator_id = (select auth.uid())
  and ((select private.has_permission('ADMIN_MODERATION')) or (select private.is_sovereign()))
);

drop policy if exists audit_logs_admin_read on public.audit_logs;
create policy audit_logs_admin_read on public.audit_logs
for select to authenticated
using (
  (select private.has_permission('ADMIN_SYSTEM'))
  or (select private.is_sovereign())
);
drop policy if exists audit_logs_user_admin_insert on public.audit_logs;
create policy audit_logs_user_admin_insert on public.audit_logs
for insert to authenticated
with check (
  actor_id = (select auth.uid())
  and (
    (select private.has_permission('ADMIN_USERS'))
    or (select private.is_sovereign())
  )
);

drop policy if exists activity_events_member_read on public.activity_events;
create policy activity_events_member_read on public.activity_events
for select to authenticated
using (
  actor_id = (select auth.uid())
  or (select private.has_permission('ADMIN_STATISTICS'))
  or (select private.is_sovereign())
);

drop policy if exists activity_events_member_insert on public.activity_events;
create policy activity_events_member_insert on public.activity_events
for insert to authenticated
with check (actor_id = (select auth.uid()));

drop policy if exists member_chronicles_owner_all on public.member_chronicles;
create policy member_chronicles_owner_all on public.member_chronicles
for all to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));


-- Restrictive active-account gate: a suspended or banned member can still
-- inspect their own profile, but cannot use any other authenticated table.
do $block$
declare
  t record;
begin
  for t in
    select tablename
    from pg_catalog.pg_tables
    where schemaname = 'public'
      and tablename <> 'profiles'
  loop
    execute pg_catalog.format(
      'drop policy if exists active_member_gate on public.%I',
      t.tablename
    );
    execute pg_catalog.format(
      'create policy active_member_gate on public.%I as restrictive for all to authenticated using ((select private.is_active_member())) with check ((select private.is_active_member()))',
      t.tablename
    );
  end loop;
end;
$block$;


-- Private media bucket for member uploads and curated gallery exhibits.
insert into storage.buckets
  (id, name, public, file_size_limit, allowed_mime_types)
values
  ('castle-media', 'castle-media', false, 52428800,
   array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists castle_media_member_upload on storage.objects;
create policy castle_media_member_upload on storage.objects
for insert to authenticated
with check (
  bucket_id = 'castle-media'
  and owner_id = (select auth.uid()::text)
  and (storage.foldername(name))[1] = (select auth.uid()::text)
  and (select private.is_active_member())
  and (
    (select private.has_permission('ADMIN_GALLERY'))
    or (select private.is_sovereign())
  )
);

drop policy if exists castle_media_authorized_read on storage.objects;
create policy castle_media_authorized_read on storage.objects
for select to authenticated
using (
  bucket_id = 'castle-media'
  and exists (
    select 1 from public.media_assets ma
    where ma.storage_bucket = storage.objects.bucket_id
      and ma.storage_path = storage.objects.name
      and (
        ma.owner_id = (select auth.uid())
        or (ma.visibility_state = 'PUBLIC' and ma.processing_state = 'READY')
        or (select private.has_permission('ADMIN_GALLERY'))
        or (select private.is_sovereign())
      )
  )
);

drop policy if exists castle_media_owner_or_gallery_update on storage.objects;
create policy castle_media_owner_or_gallery_update on storage.objects
for update to authenticated
using (
  bucket_id = 'castle-media'
  and (
    (select private.has_permission('ADMIN_GALLERY'))
    or (select private.is_sovereign())
  )
)
with check (
  bucket_id = 'castle-media'
  and (
    (select private.has_permission('ADMIN_GALLERY'))
    or (select private.is_sovereign())
  )
);

drop policy if exists castle_media_owner_or_gallery_delete on storage.objects;
create policy castle_media_owner_or_gallery_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'castle-media'
  and (
    (select private.has_permission('ADMIN_GALLERY'))
    or (select private.is_sovereign())
  )
);

-- ---------------------------------------------------------------------------
-- DATA API GRANTS: EXPLICIT, MINIMUM REQUIRED ACCESS
-- ---------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;

grant select on
  public.world_floors,
  public.world_locations,
  public.world_connections,
  public.world_doors,
  public.gallery_corridors,
  public.nobility_ranks,
  public.nobility_titles,
  public.rank_capacities
to anon, authenticated;

-- Keep the Signet recovery-key digest server-only. Column-level grants
-- are used instead of table-wide SELECT on profiles.
revoke select on table public.profiles from anon, authenticated;
grant select (
  id, display_name, signet, bio, avatar_asset_id,
  visibility_state, account_status, joined_at, updated_at
) on table public.profiles to anon, authenticated;

grant select on public.member_titles, public.announcements,
  public.imperial_decrees, public.npc_definitions, public.npc_dialogue
to anon;


create or replace function private.set_member_account_status(
  p_member_id uuid,
  p_account_status text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $account_status$
declare
  v_previous_status text;
begin
  if auth.uid() is null
     or not ((select private.has_permission('ADMIN_USERS')) or (select private.is_sovereign())) then
    raise exception using errcode = '42501', message = 'ADMIN_USERS permission is required.';
  end if;

  if p_member_id is null or p_account_status not in ('ACTIVE','SUSPENDED','BANNED') then
    raise exception using errcode = 'P0001', message = 'Invalid member account status request.';
  end if;

  select p.account_status into v_previous_status
  from public.profiles p
  where p.id = p_member_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'Member account not found.';
  end if;

  update public.profiles
  set account_status = p_account_status
  where id = p_member_id;

  insert into public.audit_logs(
    actor_id, target_member_id, action_code, target_table, target_record_id,
    previous_values, new_values, source
  )
  values (
    auth.uid(), p_member_id, 'ACCOUNT_STATUS_CHANGED', 'profiles', p_member_id::text,
    jsonb_build_object('account_status', v_previous_status),
    jsonb_build_object(
      'account_status', p_account_status,
      'reason', nullif(left(trim(coalesce(p_reason, '')), 500), '')
    ),
    'APPLICATION'
  );
end;
$account_status$;

revoke all on function private.set_member_account_status(uuid,text,text) from public, anon;
grant execute on function private.set_member_account_status(uuid,text,text) to authenticated;

create or replace function public.set_member_account_status(
  p_member_id uuid,
  p_account_status text,
  p_reason text default null
)
returns void
language plpgsql
security invoker
set search_path = pg_catalog
as $account_status_rpc$
begin
  perform private.set_member_account_status(p_member_id, p_account_status, p_reason);
end;
$account_status_rpc$;

revoke all on function public.set_member_account_status(uuid,text,text) from public, anon;
grant execute on function public.set_member_account_status(uuid,text,text) to authenticated;


create or replace function public.set_member_permission(
  p_member_id uuid,
  p_permission_code text,
  p_granted boolean,
  p_reason text default null,
  p_expires_at timestamptz default null
)
returns void
language plpgsql
security invoker
set search_path = pg_catalog
as $member_permission$
begin
  if auth.uid() is null or not private.is_sovereign() then
    raise exception using errcode = '42501', message = 'Only the Emperor may delegate administrative permissions.';
  end if;

  if p_granted and not exists (
    select 1 from public.profiles p
    where p.id = p_member_id and p.account_status = 'ACTIVE'
  ) then
    raise exception using errcode = 'P0001', message = 'New permissions may only be granted to active members.';
  end if;

  if not exists (
    select 1 from public.profiles p where p.id = p_member_id
  ) then
    raise exception using errcode = 'P0001', message = 'The target member does not exist.';
  end if;

  if not exists (
    select 1 from public.permission_catalog pc
    where pc.permission_code = p_permission_code and pc.is_admin_permission = true
  ) then
    raise exception using errcode = 'P0001', message = 'Unknown or disabled permission.';
  end if;

  if p_expires_at is not null and p_expires_at <= pg_catalog.now() then
    raise exception using errcode = 'P0001', message = 'Permission expiry must be in the future.';
  end if;

  update public.member_permissions
  set granted = false,
      revoked_at = pg_catalog.now(),
      reason = coalesce(nullif(left(trim(coalesce(p_reason, '')), 500), ''), reason)
  where member_id = p_member_id
    and permission_code = p_permission_code
    and granted = true
    and revoked_at is null;

  if p_granted then
    insert into public.member_permissions(
      member_id, permission_code, granted, granted_by, expires_at, reason
    )
    values (
      p_member_id, p_permission_code, true, auth.uid(), p_expires_at,
      nullif(left(trim(coalesce(p_reason, '')), 500), '')
    );
  end if;
end;
$member_permission$;

revoke all on function public.set_member_permission(uuid,text,boolean,text,timestamptz) from public, anon;
grant execute on function public.set_member_permission(uuid,text,boolean,text,timestamptz) to authenticated;

create or replace function public.set_rank_challenge_mode(p_mode text)
returns void
language plpgsql
security invoker
set search_path = pg_catalog
as $rank_mode$
begin
  if auth.uid() is null or not private.is_sovereign() then
    raise exception using errcode = '42501', message = 'Only the Emperor may configure rank challenges.';
  end if;

  if p_mode not in ('OFF','EMPEROR_ONLY','APPROVAL_REQUIRED','AUTOMATIC') then
    raise exception using errcode = 'P0001', message = 'Invalid rank challenge mode.';
  end if;

  update public.realm_settings
  set rank_challenge_mode = p_mode,
      updated_at = pg_catalog.now()
  where singleton = true;
end;
$rank_mode$;

revoke all on function public.set_rank_challenge_mode(text) from public, anon;
grant execute on function public.set_rank_challenge_mode(text) to authenticated;

create or replace function public.can_manage_gallery_media()
returns boolean
language sql
security invoker
set search_path = pg_catalog
as $gallery_permission$
  select auth.uid() is not null
    and (
      private.has_permission('ADMIN_GALLERY')
      or private.is_sovereign()
    );
$gallery_permission$;

revoke all on function public.can_manage_gallery_media() from public, anon;
grant execute on function public.can_manage_gallery_media() to authenticated;

-- The public RPC is SECURITY INVOKER. The private implementation needs
-- a narrowly scoped SECURITY DEFINER boundary to synchronize both records.
create or replace function private.set_gallery_item_visibility(
  p_item_id uuid,
  p_visibility_state text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $gallery_visibility_internal$
declare
  v_asset_id uuid;
  v_is_public boolean;
begin
  if auth.uid() is null
     or not (
       private.has_permission('ADMIN_GALLERY')
       or private.is_sovereign()
     ) then
    raise exception using errcode = '42501', message = 'ADMIN_GALLERY permission is required.';
  end if;

  if p_visibility_state not in ('PUBLIC','RESTRICTED','ARCHIVED') then
    raise exception using errcode = 'P0001', message = 'Invalid gallery visibility state.';
  end if;

  select gi.media_asset_id into v_asset_id
  from public.gallery_items gi
  where gi.id = p_item_id
  for update;

  if v_asset_id is null then
    raise exception using errcode = 'P0002', message = 'Gallery exhibit was not found.';
  end if;

  update public.gallery_items
  set visibility_state = p_visibility_state, updated_at = now()
  where id = p_item_id;

  select exists (
    select 1 from public.gallery_items gi
    where gi.media_asset_id = v_asset_id
      and gi.visibility_state = 'PUBLIC'
  ) into v_is_public;

  update public.media_assets
  set visibility_state = case when v_is_public then 'PUBLIC' else 'PRIVATE' end,
      updated_at = now()
  where id = v_asset_id and storage_bucket = 'castle-media';
end;
$gallery_visibility_internal$;

revoke all on function private.set_gallery_item_visibility(uuid, text) from public, anon;
grant execute on function private.set_gallery_item_visibility(uuid, text) to authenticated;

create or replace function public.set_gallery_item_visibility(
  p_item_id uuid,
  p_visibility_state text
)
returns void
language sql
security invoker
set search_path = pg_catalog
as $gallery_visibility_rpc$
  select private.set_gallery_item_visibility(p_item_id, p_visibility_state);
$gallery_visibility_rpc$;

revoke all on function public.set_gallery_item_visibility(uuid, text) from public, anon;
grant execute on function public.set_gallery_item_visibility(uuid, text) to authenticated;

grant select on
  public.permission_catalog,
  public.member_preferences,
  public.member_titles,
  public.member_permissions,
  public.authority_assignments,
  public.realm_settings,
  public.atmosphere_settings,
  public.rank_challenges,
  public.permission_catalog,
  public.member_chambers,
  public.chamber_access,
  public.chamber_invitations,
  public.media_assets,
  public.gallery_items,
  public.saved_collections,
  public.collection_items,
  public.oracle_configuration,
  public.oracle_entries,
  public.community_spaces,
  public.community_memberships,
  public.community_posts,
  public.community_comments,
  public.announcements,
  public.imperial_decrees,
  public.family_connections,
  public.moderation_records,
  public.audit_logs,
  public.activity_events,
  public.member_chronicles
to authenticated;

grant update (display_name, signet, bio, avatar_asset_id, visibility_state)
  on public.profiles to authenticated;
-- account_status is intentionally not directly writable by members.
-- Administrative changes use the permission-checked set_member_account_status RPC.

grant insert, update on public.member_preferences to authenticated;
grant insert, update on public.member_titles to authenticated;
grant insert, update on public.member_permissions to authenticated;
grant update on public.rank_capacities to authenticated;
grant update (theme_tier, visibility_state, access_policy, invitation_policy, rank_requirement, customization)
  on public.member_chambers to authenticated;
grant insert, delete on public.chamber_access to authenticated;
grant insert on public.chamber_invitations to authenticated;
grant update (status, responded_at) on public.chamber_invitations to authenticated;
grant insert on public.media_assets to authenticated;
grant update (title, visibility_state, metadata) on public.media_assets to authenticated;
grant insert, update, delete on public.saved_collections to authenticated;
grant insert, delete on public.collection_items to authenticated;
grant select, update on public.oracle_configuration to authenticated;
grant insert, update, delete on public.oracle_entries to authenticated;
grant insert on public.community_memberships to authenticated;
grant update, delete on public.community_memberships to authenticated;
grant insert, update, delete on public.community_spaces to authenticated;
grant update (status) on public.community_posts, public.community_comments to authenticated;
grant insert on public.community_posts to authenticated;
grant update (body) on public.community_posts to authenticated;
grant insert on public.community_comments to authenticated;
grant update (body) on public.community_comments to authenticated;
grant insert on public.family_connections to authenticated;
grant update (status) on public.family_connections to authenticated;
grant insert on public.activity_events to authenticated;
grant insert, update, delete on public.member_chronicles to authenticated;

grant insert, update, delete on public.gallery_items to authenticated;
grant insert, update, delete on public.npc_definitions, public.npc_dialogue to authenticated;
grant insert on public.announcements to authenticated;
grant update (title, body, audience, status, published_at) on public.announcements to authenticated;
grant insert on public.imperial_decrees to authenticated;
grant update (title, body, action_code, target_member_id, previous_values, new_values, status, published_at) on public.imperial_decrees to authenticated;
grant insert on public.moderation_records, public.audit_logs to authenticated;
grant update on public.realm_settings to authenticated;
grant update on public.atmosphere_settings to authenticated;

grant all privileges on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant usage, select on sequence public.imperial_decrees_decree_number_seq to authenticated;

-- Do not grant client write access to ranks, titles, permissions, sovereign
-- assignments, rank challenges, world structure, NPC definitions, or audit logs.
-- Those changes must be implemented through verified server-side operations.

commit;

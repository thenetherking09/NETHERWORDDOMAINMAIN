-- NetherKing persistent realm schema
-- Run this once in the Supabase SQL editor for the production project.

create extension if not exists pgcrypto;

create table if not exists public.realm_config (
    id integer primary key,
    hall_of_fame jsonb not null default '[]'::jsonb,
    gallery_portal_clips jsonb not null default '[]'::jsonb,
    featured_collections jsonb not null default '[]'::jsonb,
    special_effects jsonb not null default '{"active":"none"}'::jsonb,
    time_cycle_enabled boolean not null default true,
    updated_at timestamptz not null default now()
);

insert into public.realm_config (id)
values (1)
on conflict (id) do nothing;

-- Safe migration for existing production databases.
alter table public.realm_config
    add column if not exists hall_of_fame jsonb not null default '[]'::jsonb,
    add column if not exists gallery_portal_clips jsonb not null default '[]'::jsonb,
    add column if not exists featured_collections jsonb not null default '[]'::jsonb;

create table if not exists public.members (
    id uuid primary key default gen_random_uuid(),
    display_name text,
    signet text not null unique,
    status text not null default 'active',
    joined_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now(),
    effects jsonb not null default '{}'::jsonb,
    is_flagged boolean not null default false,
    is_banned boolean not null default false,
    notes text,
    updated_at timestamptz not null default now()
);

-- Signet ownership and personal Grimoire foundation.
alter table public.members
    add column if not exists recovery_key_hash text,
    add column if not exists recovery_key_created_at timestamptz;

create table if not exists public.member_sessions (
    id uuid primary key default gen_random_uuid(),
    member_id uuid not null references public.members(id) on delete cascade,
    token_hash text not null unique,
    expires_at timestamptz not null,
    created_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now()
);

create index if not exists member_sessions_member_idx on public.member_sessions (member_id);
create index if not exists member_sessions_expires_idx on public.member_sessions (expires_at);
alter table public.member_sessions enable row level security;

create table if not exists public.member_saved_items (
    id uuid primary key default gen_random_uuid(),
    member_id uuid not null references public.members(id) on delete cascade,
    item_type text not null check (item_type in ('image', 'clip', 'oracle_response', 'story')),
    item_key text not null,
    payload jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    unique (member_id, item_type, item_key)
);

create index if not exists member_saved_items_member_created_idx
    on public.member_saved_items (member_id, created_at desc);
alter table public.member_saved_items enable row level security;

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
revoke all on public.member_collections from anon, authenticated;
revoke all on public.member_collection_items from anon, authenticated;
revoke all on public.member_activity from anon, authenticated;



create table if not exists public.vault_metrics (
    vault text primary key,
    image_count integer not null default 0 check (image_count >= 0),
    clip_count integer not null default 0 check (clip_count >= 0),
    views bigint not null default 0 check (views >= 0),
    clicks bigint not null default 0 check (clicks >= 0),
    updated_at timestamptz not null default now()
);

insert into public.vault_metrics (vault)
values ('Otm'), ('Cleave'), ('Tape')
on conflict (vault) do nothing;

create table if not exists public.visitor_metrics (
    id uuid primary key default gen_random_uuid(),
    visitor_key text not null unique,
    first_seen timestamptz not null default now(),
    last_seen timestamptz not null default now(),
    visit_count bigint not null default 1 check (visit_count >= 0)
);

create table if not exists public.vault_events (
    id bigint generated always as identity primary key,
    vault text,
    event_type text not null,
    image_number integer,
    clip_range text,
    visitor_key text,
    created_at timestamptz not null default now()
);

create index if not exists vault_events_created_at_idx on public.vault_events (created_at desc);
create index if not exists vault_events_vault_idx on public.vault_events (vault);
create index if not exists vault_events_event_type_idx on public.vault_events (event_type);

create table if not exists public.broadcasts (
    id bigint generated always as identity primary key,
    message text not null,
    created_by text,
    status text not null default 'pending',
    telegram_message_id text,
    created_at timestamptz not null default now()
);

create table if not exists public.moderation_actions (
    id bigint generated always as identity primary key,
    member_id uuid not null references public.members(id) on delete cascade,
    action text not null,
    reason text,
    created_at timestamptz not null default now()
);

create index if not exists moderation_actions_member_idx on public.moderation_actions (member_id);
create index if not exists moderation_actions_created_at_idx on public.moderation_actions (created_at desc);

create table if not exists public.admin_sessions (
    id uuid primary key default gen_random_uuid(),
    token_hash text not null unique,
    expires_at timestamptz not null,
    created_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now()
);

create index if not exists admin_sessions_expires_idx on public.admin_sessions (expires_at);
create index if not exists admin_sessions_token_hash_idx on public.admin_sessions (token_hash);

alter table public.realm_config enable row level security;
alter table public.members enable row level security;
alter table public.vault_metrics enable row level security;
alter table public.visitor_metrics enable row level security;
alter table public.vault_events enable row level security;
alter table public.broadcasts enable row level security;
alter table public.moderation_actions enable row level security;
alter table public.admin_sessions enable row level security;

-- The application talks to these tables through the server-side Supabase
-- secret key. No browser client should receive direct table access.

create or replace function public.register_member(p_signet text)
returns public.members
language plpgsql
security definer
set search_path = public
as $$
declare
    result public.members;
    normalized text;
begin
    normalized := left(trim(coalesce(p_signet, '')), 100);
    if normalized = '' then
        raise exception 'Missing signet';
    end if;

    insert into public.members (signet, display_name, last_seen_at, updated_at)
    values (normalized, normalized, now(), now())
    on conflict (signet) do update
        set display_name = excluded.display_name,
            last_seen_at = now(),
            updated_at = now()
    returning * into result;

    return result;
end;
$$;

create or replace function public.record_realm_event(
    p_vault text,
    p_event_type text,
    p_image_number integer default null,
    p_clip_range text default null,
    p_visitor_key text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.vault_events (vault, event_type, image_number, clip_range, visitor_key)
    values (p_vault, p_event_type, p_image_number, nullif(left(coalesce(p_clip_range, ''), 80), ''), nullif(left(coalesce(p_visitor_key, ''), 100), ''));

    if p_visitor_key is not null and length(trim(p_visitor_key)) >= 8 then
        insert into public.visitor_metrics (visitor_key, first_seen, last_seen, visit_count)
        values (left(trim(p_visitor_key), 100), now(), now(), 1)
        on conflict (visitor_key) do update
            set last_seen = now(),
                visit_count = public.visitor_metrics.visit_count + 1;
    end if;

    if p_vault is not null and p_vault in ('Otm', 'Cleave', 'Tape') then
        if p_event_type = 'gallery_open' then
            update public.vault_metrics
            set views = views + 1, updated_at = now()
            where vault = p_vault;
        elsif p_event_type in ('gallery_click', 'image_view', 'clip_play', 'soul_bound', 'oracle_lookup') then
            update public.vault_metrics
            set clicks = clicks + 1, updated_at = now()
            where vault = p_vault;
        end if;
    end if;
end;
$$;

revoke all on function public.register_member(text) from public;
revoke all on function public.record_realm_event(text, text, integer, text, text) from public;

-- The Vercel server-side API uses the Supabase service_role key for RPC calls.
-- Grant only the two application RPCs needed by the public-facing API.
grant execute on function public.register_member(text) to service_role;
grant execute on function public.record_realm_event(text, text, integer, text, text) to service_role;


    
create table if not exists public.rate_limits (
    key text primary key,
    window_started timestamptz not null default now(),
    attempts integer not null default 0 check (attempts >= 0),
    updated_at timestamptz not null default now()
);

create index if not exists rate_limits_updated_at_idx
    on public.rate_limits (updated_at);

alter table public.rate_limits enable row level security;

create or replace function public.consume_rate_limit(
    p_key text,
    p_window_seconds integer,
    p_max_attempts integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $func$
declare
    current_attempts integer;
    current_window timestamptz;
    window_seconds integer := greatest(coalesce(p_window_seconds, 60), 1);
    max_attempts integer := greatest(coalesce(p_max_attempts, 1), 1);
begin
    if trim(coalesce(p_key, '')) = '' then
        raise exception 'Missing rate-limit key';
    end if;

    insert into public.rate_limits (key, window_started, attempts, updated_at)
    values (left(trim(p_key), 200), now(), 1, now())
    on conflict (key) do update
        set window_started = case
                when public.rate_limits.window_started + (window_seconds * interval '1 second') <= now()
                    then now()
                else public.rate_limits.window_started
            end,
            attempts = case
                when public.rate_limits.window_started + (window_seconds * interval '1 second') <= now()
                    then 1
                else public.rate_limits.attempts + 1
            end,
            updated_at = now()
    returning attempts, window_started
    into current_attempts, current_window;

    return current_attempts <= max_attempts;
end;
$func$;

revoke all on function public.consume_rate_limit(text, integer, integer) from public;
grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;

create or replace function public.moderate_member(
    p_member_id uuid,
    p_action text,
    p_reason text default null,
    p_effects jsonb default null
)
returns public.members
language plpgsql
security definer
set search_path = public
as $func$
declare
    result public.members;
    normalized_action text := lower(trim(coalesce(p_action, '')));
    normalized_reason text := nullif(left(coalesce(p_reason, ''), 1000), '');
begin
    if normalized_action not in (
        'flag',
        'unflag',
        'ban',
        'unban',
        'activate',
        'deactivate',
        'effect',
        'note'
    ) then
        raise exception 'Invalid moderation action';
    end if;

    update public.members
    set
        is_flagged = case
            when normalized_action = 'flag' then true
            when normalized_action = 'unflag' then false
            else is_flagged
        end,
        is_banned = case
            when normalized_action = 'ban' then true
            when normalized_action = 'unban' then false
            else is_banned
        end,
        status = case
            when normalized_action = 'activate' then 'active'
            when normalized_action = 'deactivate' then 'inactive'
            else status
        end,
        effects = case
            when normalized_action = 'effect' then coalesce(p_effects, '{}'::jsonb)
            else effects
        end,
        notes = case
            when normalized_action = 'note' then normalized_reason
            else notes
        end,
        updated_at = now()
    where id = p_member_id
    returning * into result;

    if not found then
        return null;
    end if;

    insert into public.moderation_actions (member_id, action, reason)
    values (p_member_id, normalized_action, normalized_reason);

    return result;
end;
$func$;

revoke all on function public.moderate_member(uuid, text, text, jsonb) from public;
grant execute on function public.moderate_member(uuid, text, text, jsonb) to service_role;

-- Remove expired admin sessions without requiring a scheduled job.
create or replace function public.purge_expired_admin_sessions()
returns void
language sql
security definer
set search_path = public
as $$
    delete from public.admin_sessions where expires_at <= now();
$$;

revoke all on function public.purge_expired_admin_sessions() from public;
grant execute on function public.purge_expired_admin_sessions() to service_role;




-- Living Netherworld world-state event ledger.
-- Client writes are routed through the server-side realm-state API.
create table if not exists public.realm_state_events (
    id bigint generated always as identity primary key,
    visitor_key text not null,
    action text not null,
    event_type text,
    location text,
    sigil text,
    flag text,
    value boolean,
    mood text,
    payload jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create index if not exists realm_state_events_visitor_created_idx
    on public.realm_state_events (visitor_key, created_at desc);
create index if not exists realm_state_events_type_idx
    on public.realm_state_events (event_type);
create index if not exists realm_state_events_location_idx
    on public.realm_state_events (location);

alter table public.realm_state_events enable row level security;
revoke all on public.realm_state_events from anon, authenticated;
grant all on table public.realm_state_events to service_role;
grant usage, select on sequence public.realm_state_events_id_seq to service_role;


-- Published community whispers displayed in the Summoning Chamber.
create table if not exists public.realm_messages (
    id bigint generated always as identity primary key,
    visitor_key text not null,
    display_name text not null default 'Anonymous Soul',
    message text not null check (char_length(message) between 3 and 500),
    status text not null default 'published' check (status in ('published','hidden','flagged')),
    created_at timestamptz not null default now()
);
create index if not exists realm_messages_status_created_idx on public.realm_messages (status, created_at desc);
alter table public.realm_messages enable row level security;
revoke all on public.realm_messages from anon, authenticated;
grant all on table public.realm_messages to service_role;
grant usage, select on sequence public.realm_messages_id_seq to service_role;

-- ONE-TIME CLEAN SLATE RESET
-- This reset is intentionally disabled by default. Set reset_existing_data to true
-- for ONE run in the Supabase SQL Editor, then change it back to false.
-- It deletes all rows in the application tables below, but keeps tables, functions,
-- indexes, policies, and the database schema itself.
-- Existing signets, recovery keys, sessions, saved Grimoire items, metrics, events,
-- broadcasts, moderation history, admin sessions, and realm settings will be erased.
do $reset$
declare
    reset_existing_data boolean := false;
begin
    if reset_existing_data then
        truncate table
            public.member_saved_items,
            public.member_sessions,
            public.moderation_actions,
            public.members,
            public.visitor_metrics,
            public.vault_events,
            public.vault_metrics,
            public.broadcasts,
            public.admin_sessions,
            public.rate_limits,
            public.realm_state_events,
            public.realm_messages,
            public.realm_config
        restart identity cascade;

        -- Recreate the required default configuration and empty vault counters.
        insert into public.realm_config (id) values (1);
        insert into public.vault_metrics (vault)
        values ('Otm'), ('Cleave'), ('Tape');
    end if;
end;
$reset$;



-- UNIFIED REALM EXTENSIONS (2026-11-19)
-- NETHERWORLD DOMAIN — Unified Realm / Oracle / Contact migration
-- Run once in Supabase SQL Editor AFTER COMPLETE_SCHEMA.sql.

alter table public.realm_state_events add column if not exists member_signet text;
create index if not exists realm_state_events_member_signet_idx on public.realm_state_events (member_signet, created_at desc);

create table if not exists public.oracle_memory (
 visitor_key text primary key,
 member_signet text,
 messages jsonb not null default '[]'::jsonb,
 updated_at timestamptz not null default now()
);
create index if not exists oracle_memory_updated_idx on public.oracle_memory (updated_at desc);
alter table public.oracle_memory enable row level security;
revoke all on public.oracle_memory from anon, authenticated;
grant all on public.oracle_memory to service_role;

create table if not exists public.oracle_story_progress (
 visitor_key text not null,
 story_id text not null,
 current_chapter text,
 flags jsonb not null default '{}'::jsonb,
 completed boolean not null default false,
 updated_at timestamptz not null default now(),
 primary key (visitor_key, story_id)
);
create index if not exists oracle_story_progress_updated_idx on public.oracle_story_progress (updated_at desc);
alter table public.oracle_story_progress enable row level security;
revoke all on public.oracle_story_progress from anon, authenticated;
grant all on public.oracle_story_progress to service_role;

create table if not exists public.contact_submissions (
 id bigint generated always as identity primary key,
 visitor_key text not null,
 signet text not null default 'Unknown Soul',
 urgency text not null default 'Standard Whisper',
 message text not null default '',
 media_type text,
 media_attached boolean not null default false,
 telegram_status text not null default 'pending',
 status text not null default 'new' check (status in ('new','reviewed','resolved','hidden')),
 admin_note text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists contact_submissions_status_created_idx on public.contact_submissions (status, created_at desc);
create index if not exists contact_submissions_visitor_created_idx on public.contact_submissions (visitor_key, created_at desc);
alter table public.contact_submissions enable row level security;
revoke all on public.contact_submissions from anon, authenticated;
grant all on public.contact_submissions to service_role;
grant usage, select on sequence public.contact_submissions_id_seq to service_role;

alter table public.realm_messages drop constraint if exists realm_messages_status_check;
alter table public.realm_messages add constraint realm_messages_status_check check (status in ('published','hidden','flagged','pending'));
alter table public.realm_messages alter column status set default 'pending';
create index if not exists realm_messages_visitor_created_idx on public.realm_messages (visitor_key, created_at desc);

create or replace function public.purge_expired_rate_limits()
returns void language sql security definer set search_path = public as $$
 delete from public.rate_limits where updated_at < now() - interval '2 hours';
$$;
revoke all on function public.purge_expired_rate_limits() from public;
grant execute on function public.purge_expired_rate_limits() to service_role;

create or replace function public.record_realm_event(
 p_vault text, p_event_type text, p_image_number integer default null,
 p_clip_range text default null, p_visitor_key text default null
)
returns void language plpgsql security definer set search_path = public as $$
begin
 insert into public.vault_events(vault,event_type,image_number,clip_range,visitor_key)
 values(p_vault,p_event_type,p_image_number,nullif(left(coalesce(p_clip_range,''),80),''),
        nullif(left(coalesce(p_visitor_key,''),100),''));
 if p_visitor_key is not null and length(trim(p_visitor_key)) >= 8 then
  if p_event_type='visit' then
   insert into public.visitor_metrics(visitor_key,first_seen,last_seen,visit_count)
   values(left(trim(p_visitor_key),100),now(),now(),1)
   on conflict(visitor_key) do update set last_seen=now(),visit_count=public.visitor_metrics.visit_count+1;
  else
   insert into public.visitor_metrics(visitor_key,first_seen,last_seen,visit_count)
   values(left(trim(p_visitor_key),100),now(),now(),0)
   on conflict(visitor_key) do update set last_seen=now();
  end if;
 end if;
 if p_vault is not null and p_vault in ('Otm','Cleave','Tape') then
  if p_event_type='gallery_open' then
   update public.vault_metrics set views=views+1,updated_at=now() where vault=p_vault;
  elsif p_event_type in ('gallery_click','image_view','clip_play','soul_bound','oracle_lookup') then
   update public.vault_metrics set clicks=clicks+1,updated_at=now() where vault=p_vault;
  end if;
 end if;
end;
$$;
revoke all on function public.record_realm_event(text,text,integer,text,text) from public;
grant execute on function public.record_realm_event(text,text,integer,text,text) to service_role;


-- ============================================================
-- NETHERWORLD IDENTITY, LIVING REALM, ECONOMY & SHRINE REWARDS
-- Append-only extension for COMPLETE_SCHEMA.sql.
-- All gameplay writes occur through SECURITY DEFINER RPCs.
-- ============================================================

create table if not exists public.member_world_profiles (
  member_id uuid primary key references public.members(id) on delete cascade,
  rank text not null default 'Commoner'
    check (rank in ('Commoner','Baron','Viscount','Count','Marquise','King','Emperor')),
  chamber text not null default 'Unchosen Chamber',
  title text,
  soul_tribute bigint not null default 0 check (soul_tribute >= 0),
  oracle_trust integer not null default 0 check (oracle_trust >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.member_reputations (
  member_id uuid not null references public.members(id) on delete cascade,
  location text not null check (location in ('castle','oracle','contact','village','forest','shrine','gallery','soul')),
  reputation integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (member_id, location)
);

create table if not exists public.member_permissions (
  member_id uuid not null references public.members(id) on delete cascade,
  permission text not null,
  granted boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  granted_by text,
  updated_at timestamptz not null default now(),
  primary key (member_id, permission)
);

create table if not exists public.member_achievements (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  achievement_key text not null,
  title text not null,
  description text not null default '',
  earned_at timestamptz not null default now(),
  unique (member_id, achievement_key)
);

create table if not exists public.world_npcs (
  id uuid primary key default gen_random_uuid(),
  location text not null check (location in ('village','forest','shrine')),
  name text not null,
  description text not null default '',
  faction text not null default 'Unaligned',
  personality text not null default '',
  available_actions text[] not null default array['talk']::text[],
  rank_requirement text check (rank_requirement is null or rank_requirement in ('Commoner','Baron','Viscount','Count','Marquise','King','Emperor')),
  required_permission text,
  active boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.world_interactions (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.members(id) on delete cascade,
  npc_id uuid references public.world_npcs(id) on delete set null,
  location text not null,
  interaction text not null,
  outcome jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists world_interactions_member_created_idx
  on public.world_interactions(member_id, created_at desc);

create table if not exists public.member_npc_state (
  member_id uuid not null references public.members(id) on delete cascade,
  npc_id uuid not null references public.world_npcs(id) on delete cascade,
  hp_remaining integer not null default 10 check (hp_remaining >= 0),
  defeated_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (member_id,npc_id)
);

create table if not exists public.world_trade_catalog (
  item_key text primary key,
  title text not null,
  buy_price bigint not null default 1 check (buy_price >= 0),
  sell_price bigint not null default 1 check (sell_price >= 0),
  stock integer check (stock is null or stock >= 0),
  required_permission text,
  rank_requirement text check (rank_requirement is null or rank_requirement in ('Commoner','Baron','Viscount','Count','Marquise','King','Emperor')),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.world_trade_catalog add column if not exists required_permission text;
alter table public.world_trade_catalog add column if not exists rank_requirement text;

create table if not exists public.world_inventory (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  item_key text not null,
  quantity integer not null default 0 check (quantity >= 0),
  metadata jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (member_id, item_key)
);

create table if not exists public.gallery_reward_pool (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  rarity text not null default 'common' check (rarity in ('common','uncommon','rare','epic','legendary')),
  media_bucket text not null,
  media_path text not null,
  duration_seconds numeric(6,3) not null check (duration_seconds >= 0 and duration_seconds < 30),
  tribute_cost bigint not null default 10 check (tribute_cost > 0),
  active boolean not null default true,
  weight integer not null default 1 check (weight > 0),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.member_gallery_cards (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  reward_id uuid references public.gallery_reward_pool(id) on delete set null,
  title text not null,
  rarity text not null,
  media_bucket text not null,
  media_path text not null,
  duration_seconds numeric(6,3) not null check (duration_seconds >= 0 and duration_seconds < 30),
  tribute_paid bigint not null check (tribute_paid > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists member_gallery_cards_member_created_idx
  on public.member_gallery_cards(member_id, created_at desc);

create table if not exists public.royal_registry_history (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.members(id) on delete cascade,
  old_rank text,
  new_rank text,
  old_chamber text,
  new_chamber text,
  old_title text,
  new_title text,
  old_permissions jsonb not null default '[]'::jsonb,
  new_permissions jsonb not null default '[]'::jsonb,
  reason text,
  changed_by text not null default 'The Emperor',
  created_at timestamptz not null default now()
);

create table if not exists public.world_broadcast_events (
  id bigint generated always as identity primary key,
  event_key text not null,
  location text not null default 'castle',
  message text not null,
  voice_line text not null,
  audience text not null default 'all',
  payload jsonb not null default '{}'::jsonb,
  -- Keep this as text because legacy production databases may use either bigint or uuid for broadcasts.id.
  broadcast_id text,
  created_at timestamptz not null default now()
);

create index if not exists world_broadcast_events_created_idx
  on public.world_broadcast_events(created_at desc);

alter table public.member_world_profiles enable row level security;
alter table public.member_reputations enable row level security;
alter table public.member_permissions enable row level security;
alter table public.member_achievements enable row level security;
alter table public.world_npcs enable row level security;
alter table public.world_interactions enable row level security;
alter table public.world_inventory enable row level security;
alter table public.member_npc_state enable row level security;
alter table public.world_trade_catalog enable row level security;
alter table public.gallery_reward_pool enable row level security;
alter table public.member_gallery_cards enable row level security;
alter table public.royal_registry_history enable row level security;
alter table public.world_broadcast_events enable row level security;

revoke all on public.member_world_profiles, public.member_reputations, public.member_permissions,
  public.member_achievements, public.world_npcs, public.world_interactions, public.world_inventory, public.member_npc_state, public.world_trade_catalog,
  public.gallery_reward_pool, public.member_gallery_cards, public.royal_registry_history,
  public.world_broadcast_events from anon, authenticated;

grant all on public.member_world_profiles, public.member_reputations, public.member_permissions,
  public.member_achievements, public.world_npcs, public.world_interactions, public.world_inventory,
  public.member_npc_state, public.world_trade_catalog, public.gallery_reward_pool, public.member_gallery_cards, public.royal_registry_history,
  public.world_broadcast_events to service_role;
grant usage, select on sequence public.world_interactions_id_seq,
  public.royal_registry_history_id_seq, public.world_broadcast_events_id_seq to service_role;

-- Ensure new souls receive their world profile automatically after registration.
create or replace function public.ensure_member_world_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.member_world_profiles(member_id)
  values(new.id)
  on conflict(member_id) do nothing;
  return new;
end;
$$;

drop trigger if exists members_create_world_profile on public.members;
create trigger members_create_world_profile
after insert on public.members
for each row execute function public.ensure_member_world_profile();

-- Give every existing soul a default profile without changing existing member data.
insert into public.member_world_profiles(member_id)
select id from public.members
on conflict (member_id) do nothing;

-- Royal Registry: atomic update, audit record, permission replacement and optional castle broadcast.
create or replace function public.royal_registry_update_member(
  p_member_id uuid,
  p_rank text,
  p_chamber text,
  p_title text default null,
  p_permissions jsonb default '[]'::jsonb,
  p_reason text default null,
  p_announce boolean default false,
  p_emperor_signet text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  target public.members;
  old_profile public.member_world_profiles;
  clean_permissions jsonb := '[]'::jsonb;
  old_permissions jsonb := '[]'::jsonb;
  new_permissions jsonb := '[]'::jsonb;
  permission_item text;
  changed boolean := false;
  broadcast_row public.broadcasts;
  announcement text;
begin
  select * into target from public.members where id = p_member_id for update;
  if not found then raise exception 'Member not found'; end if;

  if p_rank not in ('Commoner','Baron','Viscount','Count','Marquise','King','Emperor') then
    raise exception 'Invalid rank';
  end if;
  if p_rank = 'Emperor' and (coalesce(trim(p_emperor_signet),'') = '' or target.signet <> p_emperor_signet) then
    raise exception 'Emperor rank is reserved for the configured sovereign signet';
  end if;
  if p_rank <> 'Emperor' and target.signet = nullif(trim(p_emperor_signet),'') then
    raise exception 'The configured sovereign cannot be demoted through the ordinary registry';
  end if;
  if coalesce(trim(p_chamber),'') = '' then raise exception 'Chamber is required'; end if;
  if jsonb_typeof(coalesce(p_permissions,'[]'::jsonb)) <> 'array' then raise exception 'Permissions must be an array'; end if;

  select * into old_profile from public.member_world_profiles where member_id = p_member_id for update;
  if not found then
    insert into public.member_world_profiles(member_id) values(p_member_id)
    returning * into old_profile;
  end if;

  select coalesce(jsonb_agg(permission order by permission),'[]'::jsonb)
    into old_permissions
    from public.member_permissions where member_id = p_member_id and granted = true;

  for permission_item in select jsonb_array_elements_text(coalesce(p_permissions,'[]'::jsonb))
  loop
    if permission_item not in (
      'oracle.deep_archive','oracle.memory_vault','oracle.vision_chamber','oracle.creation_chamber',
      'contact.priority','contact.high_priority','contact.royal_correspondence','contact.direct_royal_channel',
      'gallery.special_download','gallery.hall_of_fame','gallery.bind_relic',
      'shrine.tier_1','shrine.tier_2','shrine.tier_3','shrine.forbidden_offerings',
      'village.noble_market','village.trade_license','forest.hidden_paths',
      'community.council','chamber.special','archive.forbidden'
    ) then
      raise exception 'Unknown permission: %', permission_item;
    end if;
    if not clean_permissions ? permission_item then
      clean_permissions := clean_permissions || jsonb_build_array(permission_item);
    end if;
  end loop;

  select coalesce(jsonb_agg(value order by value),'[]'::jsonb) into new_permissions
    from jsonb_array_elements_text(clean_permissions) as permission_values(value);
  changed := old_profile.rank is distinct from p_rank
    or old_profile.chamber is distinct from trim(p_chamber)
    or old_profile.title is distinct from nullif(trim(coalesce(p_title,'')),'')
    or old_permissions is distinct from new_permissions;

  update public.member_world_profiles
    set rank = p_rank, chamber = trim(p_chamber),
        title = nullif(trim(coalesce(p_title,'')),''),
        updated_at = now()
    where member_id = p_member_id;

  delete from public.member_permissions where member_id = p_member_id;
  insert into public.member_permissions(member_id,permission,granted,granted_by)
  select p_member_id, value, true, 'Royal Registry'
    from jsonb_array_elements_text(new_permissions);

  insert into public.royal_registry_history(
    member_id,old_rank,new_rank,old_chamber,new_chamber,old_title,new_title,
    old_permissions,new_permissions,reason
  ) values (
    p_member_id,old_profile.rank,p_rank,old_profile.chamber,trim(p_chamber),
    old_profile.title,nullif(trim(coalesce(p_title,'')),''),
    old_permissions,new_permissions,nullif(left(trim(coalesce(p_reason,'')),500),'')
  );

  if changed and p_announce then
    announcement := case
      when old_profile.rank is distinct from p_rank then target.signet || ' has been named ' || upper(p_rank) || ' by decree of the Emperor.'
      when old_profile.chamber is distinct from trim(p_chamber) then target.signet || ' has been assigned to ' || trim(p_chamber) || '.'
      when old_profile.title is distinct from nullif(trim(coalesce(p_title,'')),'') then target.signet || ' has received an honorary title: ' || trim(p_title) || '.'
      else 'The Royal Registry has changed the privileges of ' || target.signet || '.'
    end;
    insert into public.broadcasts(message,created_by,status)
      values(announcement,'Royal Registry','pending') returning * into broadcast_row;
    insert into public.world_broadcast_events(event_key,location,message,voice_line,audience,payload,broadcast_id)
      values('royal_registry_change','castle',announcement,
        'HEAR THE WILL OF THE NETHER EMPEROR. ' || announcement,
        'all',jsonb_build_object('memberId',p_member_id,'rank',p_rank,'chamber',trim(p_chamber)),broadcast_row.id::text);
  end if;

  return jsonb_build_object(
    'memberId',p_member_id,'rank',p_rank,'chamber',trim(p_chamber),
    'title',nullif(trim(coalesce(p_title,'')),''),'permissions',new_permissions,
    'changed',changed,'announced',changed and p_announce
  );
end;
$$;

-- NPC encounters. Each completed action is resolved and rewarded in one transaction.
create or replace function public.resolve_world_interaction(
  p_member_id uuid,
  p_location text,
  p_npc_id uuid,
  p_interaction text,
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  npc public.world_npcs;
  profile public.member_world_profiles;
  rank_order text[] := array['Commoner','Baron','Viscount','Count','Marquise','King','Emperor'];
  rank_level integer;
  reward integer := 0;
  rep_reward integer := 0;
  tribute_after bigint;
  rep_after integer;
  message text;
  v_item_key text;
  v_direction text;
  v_quantity integer;
  v_trade public.world_trade_catalog;
  v_npc_hp integer;
  v_defeated boolean := false;
  inventory_after integer;
  cooldown_count integer;
begin
  if p_location not in ('village','forest','shrine') then raise exception 'Invalid location'; end if;
  if p_interaction not in ('talk','trade','quest','loot','attack','help','investigate') then raise exception 'Invalid interaction'; end if;

  select * into npc from public.world_npcs
    where id = p_npc_id and location = p_location and active = true for update;
  if not found then raise exception 'NPC not found'; end if;

  select * into profile from public.member_world_profiles where member_id = p_member_id for update;
  if not found then raise exception 'Member profile not found'; end if;

  rank_level := array_position(rank_order, profile.rank);
  if npc.rank_requirement is not null and rank_level < array_position(rank_order,npc.rank_requirement) then
    raise exception 'Rank requirement not met';
  end if;
  if npc.required_permission is not null and not exists (
    select 1 from public.member_permissions where member_id=p_member_id and permission=npc.required_permission and granted=true
  ) then raise exception 'Permission required'; end if;
  if not (p_interaction = any(npc.available_actions)) then raise exception 'Action unavailable'; end if;

  select count(*) into cooldown_count from public.world_interactions
    where member_id=p_member_id and npc_id=p_npc_id and interaction=p_interaction
      and created_at > now() - interval '60 seconds';
  if cooldown_count >= 3 then raise exception 'Encounter cooldown active'; end if;

  if p_interaction = 'talk' then
    reward := 1; rep_reward := 2;
    message := npc.name || ' acknowledges your presence. The encounter is remembered.';
  elsif p_interaction = 'help' then
    reward := 4; rep_reward := 5;
    message := 'Your assistance earns the respect of ' || npc.name || '.';
  elsif p_interaction = 'investigate' then
    reward := 3; rep_reward := 3;
    message := 'You uncover a small trace left behind in ' || p_location || '.';
  elsif p_interaction = 'quest' then
    reward := 12; rep_reward := 10;
    message := 'The task is completed. ' || npc.name || ' records your deed.';
  elsif p_interaction = 'trade' then
    v_item_key := nullif(left(coalesce(p_payload->>'itemKey',''),60),'');
    v_direction := lower(coalesce(p_payload->>'direction','sell'));
    v_quantity := greatest(1,least(10,coalesce((p_payload->>'quantity')::integer,1)));
    if v_item_key is null or v_direction not in ('buy','sell') then raise exception 'Choose a valid trade item and direction'; end if;
    select * into v_trade from public.world_trade_catalog where item_key=v_item_key and active=true for update;
    if not found then raise exception 'Trade item unavailable'; end if;
    if v_trade.required_permission is not null and not exists(
      select 1 from public.member_permissions where member_id=p_member_id and permission=v_trade.required_permission and granted=true
    ) then raise exception 'Trade permission required'; end if;
    if v_trade.rank_requirement is not null and rank_level < array_position(rank_order,v_trade.rank_requirement) then
      raise exception 'Trade rank requirement not met';
    end if;
    if v_direction='buy' then
      if v_trade.stock is not null and v_trade.stock < v_quantity then raise exception 'Insufficient market stock'; end if;
      reward := -(v_trade.buy_price * v_quantity);
      rep_reward := 1;
      if profile.soul_tribute < abs(reward) then raise exception 'Insufficient Soul Tribute for this purchase'; end if;
      if v_trade.stock is not null then
        update public.world_trade_catalog set stock=stock-v_quantity,updated_at=now() where item_key=v_item_key;
      end if;
      insert into public.world_inventory(member_id,item_key,quantity)
        values(p_member_id,v_item_key,v_quantity)
        on conflict(member_id,item_key) do update set quantity=public.world_inventory.quantity+excluded.quantity,updated_at=now();
      message := 'You purchase ' || v_quantity || ' ' || v_trade.title || '.';
    else
      select quantity into inventory_after from public.world_inventory
        where member_id=p_member_id and item_key=v_item_key for update;
      if coalesce(inventory_after,0) < v_quantity then raise exception 'Insufficient inventory to sell';
      end if;
      update public.world_inventory set quantity=quantity-v_quantity,updated_at=now()
        where member_id=p_member_id and item_key=v_item_key;
      reward := v_trade.sell_price * v_quantity;
      rep_reward := 2;
      if v_trade.stock is not null then
        update public.world_trade_catalog set stock=stock+v_quantity,updated_at=now() where item_key=v_item_key;
      end if;
      message := 'You sell ' || v_quantity || ' ' || v_trade.title || ' and earn ' || reward || ' Soul Tribute.';
    end if;
    v_item_key := v_trade.item_key;
  elsif p_interaction = 'loot' then
    reward := 8; rep_reward := -2;
    v_item_key := 'found_relic';
    insert into public.world_inventory(member_id,item_key,quantity)
      values(p_member_id,v_item_key,1)
      on conflict(member_id,item_key) do update set quantity=public.world_inventory.quantity+1,updated_at=now();
    message := 'You claim an abandoned relic. The realm remembers how it was obtained.';
  elsif p_interaction = 'attack' then
    insert into public.member_npc_state(member_id,npc_id,hp_remaining)
      values(p_member_id,p_npc_id,10)
      on conflict(member_id,npc_id) do nothing;
    select hp_remaining into v_npc_hp from public.member_npc_state
      where member_id=p_member_id and npc_id=p_npc_id for update;
    if v_npc_hp <= 0 then raise exception 'This encounter has already been defeated'; end if;
    v_npc_hp := greatest(0,v_npc_hp-5);
    v_defeated := v_npc_hp=0;
    update public.member_npc_state set hp_remaining=v_npc_hp,
      defeated_at=case when v_defeated then now() else defeated_at end,updated_at=now()
      where member_id=p_member_id and npc_id=p_npc_id;
    reward := case when v_defeated then 20 else 2 end;
    rep_reward := case when v_defeated then -12 else -5 end;
    if v_defeated then
      v_item_key := 'hunted_trophy';
      insert into public.world_inventory(member_id,item_key,quantity)
        values(p_member_id,v_item_key,1)
        on conflict(member_id,item_key) do update set quantity=public.world_inventory.quantity+1,updated_at=now();
      message := 'The encounter is defeated. A trophy is claimed, but the realm will remember the violence.';
    else
      message := 'The encounter is wounded but not defeated. The realm records your aggression.';
    end if;
  end if;

  update public.member_world_profiles
    set soul_tribute=soul_tribute+reward,updated_at=now()
    where member_id=p_member_id returning soul_tribute into tribute_after;

  insert into public.member_reputations(member_id,location,reputation)
    values(p_member_id,p_location,rep_reward)
    on conflict(member_id,location) do update
      set reputation=greatest(-1000,least(1000,public.member_reputations.reputation+rep_reward)),updated_at=now()
    returning reputation into rep_after;

  message := message || ' Your Royal Registry standing is known here: ' || profile.rank || '.';

  insert into public.world_interactions(member_id,npc_id,location,interaction,outcome)
    values(p_member_id,p_npc_id,p_location,p_interaction,
      jsonb_build_object('message',message,'tributeChange',reward,'reputationChange',rep_reward,'defeated',v_defeated,'hpRemaining',v_npc_hp));

  return jsonb_build_object(
    'message',message,'tributeChange',reward,'soulTribute',tribute_after,
    'reputationChange',rep_reward,'reputation',rep_after,'inventoryItem',v_item_key,'defeated',v_defeated,'hpRemaining',v_npc_hp
  );
end;
$$;

-- Sacrifice tribute at the Shrine and receive a private Gallery Card.
-- Reward media must be configured by the Emperor in gallery_reward_pool.
create or replace function public.sacrifice_soul_tribute(p_member_id uuid,p_amount bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  profile public.member_world_profiles;
  reward public.gallery_reward_pool;
  card public.member_gallery_cards;
  roll bigint;
  total_weight bigint;
  running_weight bigint := 0;
  message text;
begin
  if p_amount is null or p_amount < 1 or p_amount > 1000000 then raise exception 'Invalid offering'; end if;
  select * into profile from public.member_world_profiles where member_id=p_member_id for update;
  if not found then raise exception 'Member profile not found'; end if;
  if profile.soul_tribute < p_amount then raise exception 'Insufficient Soul Tribute'; end if;
  if p_amount > 25 and array_position(array['Commoner','Baron','Viscount','Count','Marquise','King','Emperor'],profile.rank) < 2
    and not exists(select 1 from public.member_permissions where member_id=p_member_id and permission='shrine.tier_1' and granted=true) then
    raise exception 'Shrine Tier I requires Baron standing or an explicit privilege';
  end if;
  if p_amount > 100 and array_position(array['Commoner','Baron','Viscount','Count','Marquise','King','Emperor'],profile.rank) < 4
    and not exists(select 1 from public.member_permissions where member_id=p_member_id and permission='shrine.tier_2' and granted=true) then
    raise exception 'Shrine Tier II requires Count standing or an explicit privilege';
  end if;
  if p_amount > 250 and array_position(array['Commoner','Baron','Viscount','Count','Marquise','King','Emperor'],profile.rank) < 6
    and not exists(select 1 from public.member_permissions where member_id=p_member_id and permission='shrine.tier_3' and granted=true) then
    raise exception 'Shrine Tier III requires King standing or an explicit privilege';
  end if;
  if p_amount > 500 and not exists(
    select 1 from public.member_permissions where member_id=p_member_id and permission='shrine.forbidden_offerings' and granted=true
  ) then raise exception 'Forbidden Offerings privilege required'; end if;

  select coalesce(sum(weight),0) into total_weight
    from public.gallery_reward_pool
    where active=true and duration_seconds < 30 and tribute_cost <= p_amount
      and (rarity <> 'epic' or array_position(array['Commoner','Baron','Viscount','Count','Marquise','King','Emperor'],profile.rank) >= 5 or exists(select 1 from public.member_permissions where member_id=p_member_id and permission='gallery.special_download' and granted=true))
      and (rarity <> 'legendary' or array_position(array['Commoner','Baron','Viscount','Count','Marquise','King','Emperor'],profile.rank) >= 6 or exists(select 1 from public.member_permissions where member_id=p_member_id and permission='gallery.special_download' and granted=true));
  if total_weight <= 0 then raise exception 'No Gallery Card rewards are currently available for this offering'; end if;

  roll := floor(random()*total_weight)::bigint + 1;
  for reward in
    select * from public.gallery_reward_pool
    where active=true and duration_seconds < 30 and tribute_cost <= p_amount
      and (rarity <> 'epic' or array_position(array['Commoner','Baron','Viscount','Count','Marquise','King','Emperor'],profile.rank) >= 5 or exists(select 1 from public.member_permissions where member_id=p_member_id and permission='gallery.special_download' and granted=true))
      and (rarity <> 'legendary' or array_position(array['Commoner','Baron','Viscount','Count','Marquise','King','Emperor'],profile.rank) >= 6 or exists(select 1 from public.member_permissions where member_id=p_member_id and permission='gallery.special_download' and granted=true))
    order by id
  loop
    running_weight := running_weight + reward.weight;
    if running_weight >= roll then exit; end if;
  end loop;
  if reward.id is null then raise exception 'Reward selection failed'; end if;

  update public.member_world_profiles
    set soul_tribute=soul_tribute-p_amount,updated_at=now()
    where member_id=p_member_id returning * into profile;

  insert into public.member_gallery_cards(
    member_id,reward_id,title,rarity,media_bucket,media_path,duration_seconds,tribute_paid
  ) values (
    p_member_id,reward.id,reward.title,reward.rarity,reward.media_bucket,reward.media_path,
    reward.duration_seconds,p_amount
  ) returning * into card;

  insert into public.member_achievements(member_id,achievement_key,title,description)
    values(p_member_id,'first_shrine_offering','First Offering','Made an offering at the Shrine of the Nether Emperor.')
    on conflict(member_id,achievement_key) do nothing;

  message := 'The Shrine accepts your tribute and seals ' || reward.title || ' into your Grimoire.';
  insert into public.world_interactions(member_id,location,interaction,outcome)
    values(p_member_id,'shrine','sacrifice',
      jsonb_build_object('message',message,'tributePaid',p_amount,'cardId',card.id,'rarity',card.rarity));

  return jsonb_build_object(
    'message',message,'soulTribute',profile.soul_tribute,
    'card',jsonb_build_object('id',card.id,'title',card.title,'rarity',card.rarity,'duration_seconds',card.duration_seconds)
  );
end;
$$;

-- Restrict all game-changing RPCs to the server-side service role.
revoke all on function public.royal_registry_update_member(uuid,text,text,text,jsonb,text,boolean,text) from public, anon, authenticated;
revoke all on function public.resolve_world_interaction(uuid,text,uuid,text,jsonb) from public, anon, authenticated;
revoke all on function public.sacrifice_soul_tribute(uuid,bigint) from public, anon, authenticated;
grant execute on function public.royal_registry_update_member(uuid,text,text,text,jsonb,text,boolean,text) to service_role;
grant execute on function public.resolve_world_interaction(uuid,text,uuid,text,jsonb) to service_role;
grant execute on function public.sacrifice_soul_tribute(uuid,bigint) to service_role;

-- Seed initial inhabitants. Replace descriptions and add further NPCs as the world expands.
insert into public.world_npcs(location,name,description,faction,personality,available_actions,metadata)
select * from (values
 ('village','Mara the Bone-Merchant','A trader beneath a crooked awning. She remembers fair bargains and broken promises.','Village Traders','Cautious, shrewd and observant.',array['talk','trade','quest','help']::text[],'{"role":"merchant"}'::jsonb),
 ('village','The Ashen Beggar','A silent wanderer who knows which abandoned houses still hold offerings.','The Forsaken','Cryptic and easily offended.',array['talk','help','investigate','loot']::text[],'{"role":"wanderer"}'::jsonb),
 ('forest','The Wailing Huntsman','A masked figure following tracks that vanish before dawn.','Wailing Souls','Suspicious of strangers; respects courage.',array['talk','quest','investigate','loot','attack']::text[],'{"role":"hunter"}'::jsonb),
 ('forest','The Hollow Stag-Keeper','A keeper of paths hidden behind the blackthorn veil.','Old Forest','Speaks in riddles; guards forgotten trails.',array['talk','help','quest','investigate']::text[],'{"role":"keeper","permission":"forest.hidden_paths"}'::jsonb),
 ('shrine','The Veiled Acolyte','An attendant who receives offerings on behalf of the Nether Emperor.','Shrine','Formal, solemn and unwavering.',array['talk','quest','help']::text[],'{"role":"acolyte"}'::jsonb),
 ('shrine','The Keeper of Ashes','An ancient custodian who records the worth of every sacrifice.','Shrine','Patient and severe.',array['talk','investigate','quest']::text[],'{"role":"keeper"}'::jsonb)
) as seed(location,name,description,faction,personality,available_actions,metadata)
where not exists (
  select 1 from public.world_npcs n where n.location=seed.location and n.name=seed.name
);


insert into public.world_trade_catalog(item_key,title,buy_price,sell_price,stock) values
 ('village_trade_goods','Village Trade Goods',4,2,null),
 ('found_relic','Found Relic',12,6,null),
 ('hunted_trophy','Hunted Trophy',18,9,null),
 ('blackthorn_herb','Blackthorn Herb',6,3,null),
 ('ashen_token','Ashen Token',10,5,null),
 ('royal_ink','Royal Ink',35,18,null),
 ('merchant_seal','Merchant Seal',60,30,null)
on conflict(item_key) do nothing;

update public.world_trade_catalog set required_permission='village.noble_market' where item_key='royal_ink';
update public.world_trade_catalog set required_permission='village.trade_license' where item_key='merchant_seal';

update public.world_npcs set required_permission='forest.hidden_paths'
where location='forest' and name='The Hollow Stag-Keeper';

-- The card reward pool is intentionally not seeded with fabricated media paths.
-- Add only real, verified videos with a real Supabase Storage bucket/path and duration < 30 seconds.

-- Ensure server-side RPC inserts can use all identity/realm sequence-backed tables.
grant usage, select on all sequences in schema public to service_role;

grant all on public.broadcasts to service_role;


-- ============================================================
-- NETHERWORLD WORLD QUESTS / PERSISTENT PROGRESSION
-- ============================================================

create table if not exists public.world_quests (
  id uuid primary key default gen_random_uuid(),
  quest_key text not null unique,
  title text not null,
  description text not null default '',
  location text not null check (location in ('village','forest','shrine')),
  objective_type text not null default 'interaction_count'
    check (objective_type in ('interaction_count','sacrifice_count')),
  objective_location text check (objective_location is null or objective_location in ('village','forest','shrine')),
  objective_interaction text,
  objective_target integer not null default 1 check (objective_target > 0),
  reward_tribute bigint not null default 0 check (reward_tribute >= 0),
  rank_requirement text check (rank_requirement is null or rank_requirement in ('Commoner','Baron','Viscount','Count','Marquise','King','Emperor')),
  required_permission text,
  active boolean not null default true,
  sort_order integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.member_world_quests (
  member_id uuid not null references public.members(id) on delete cascade,
  quest_id uuid not null references public.world_quests(id) on delete cascade,
  quest_key text not null,
  status text not null default 'active'
    check (status in ('active','completed','claimed','abandoned')),
  progress integer not null default 0 check (progress >= 0),
  accepted_at timestamptz not null default now(),
  completed_at timestamptz,
  claimed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (member_id, quest_id),
  unique (member_id, quest_key)
);

create index if not exists world_quests_active_order_idx
  on public.world_quests(active, sort_order, quest_key);
create index if not exists member_world_quests_member_status_idx
  on public.member_world_quests(member_id, status, updated_at desc);

alter table public.world_quests enable row level security;
alter table public.member_world_quests enable row level security;
revoke all on public.world_quests, public.member_world_quests from anon, authenticated;
grant all on public.world_quests, public.member_world_quests to service_role;

create or replace function public.sync_world_quest_progress(p_member_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  quest public.world_quests;
  progress_row public.member_world_quests;
  calculated integer;
  synced integer := 0;
begin
  if not exists(select 1 from public.members where id=p_member_id and status='active' and is_banned=false) then
    raise exception 'Member not active';
  end if;

  for quest in select * from public.world_quests where active=true order by sort_order, quest_key loop
    if quest.rank_requirement is not null and not exists(
      select 1 from public.member_world_profiles p
      where p.member_id=p_member_id
        and array_position(array['Commoner','Baron','Viscount','Count','Marquise','King','Emperor'],p.rank)
          >= array_position(array['Commoner','Baron','Viscount','Count','Marquise','King','Emperor'],quest.rank_requirement)
    ) then
      continue;
    end if;
    if quest.required_permission is not null and not exists(
      select 1 from public.member_permissions
      where member_id=p_member_id and permission=quest.required_permission and granted=true
    ) then
      continue;
    end if;

    if quest.objective_type='sacrifice_count' then
      select count(*)::integer into calculated
      from public.world_interactions wi
      where wi.member_id=p_member_id
        and wi.interaction='sacrifice'
        and (quest.objective_location is null or wi.location=quest.objective_location);
    else
      select count(*)::integer into calculated
      from public.world_interactions wi
      where wi.member_id=p_member_id
        and (quest.objective_location is null or wi.location=quest.objective_location)
        and (quest.objective_interaction is null or wi.interaction=quest.objective_interaction);
    end if;

    calculated := least(quest.objective_target, greatest(0,coalesce(calculated,0)));

    select * into progress_row
    from public.member_world_quests
    where member_id=p_member_id and quest_id=quest.id
    for update;

    if not found then
      continue;
    end if;

    if progress_row.status in ('active','completed') then
      update public.member_world_quests
      set progress=calculated,
          status=case when calculated >= quest.objective_target then 'completed' else 'active' end,
          completed_at=case when calculated >= quest.objective_target and completed_at is null then now() else completed_at end,
          updated_at=now()
      where member_id=p_member_id and quest_id=quest.id;
      synced := synced + 1;
    end if;
  end loop;

  return jsonb_build_object('memberId',p_member_id,'synced',synced);
end;
$$;

create or replace function public.resolve_world_quest(
  p_member_id uuid,
  p_quest_key text,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  quest public.world_quests;
  progress_row public.member_world_quests;
  profile public.member_world_profiles;
  rank_level integer;
begin
  if not exists(select 1 from public.members where id=p_member_id and status='active' and is_banned=false) then
    raise exception 'Member not active';
  end if;

  select * into quest from public.world_quests
  where quest_key=p_quest_key and active=true
  for update;
  if not found then raise exception 'Unknown quest'; end if;

  select * into profile from public.member_world_profiles where member_id=p_member_id for update;
  if not found then raise exception 'Member profile not found'; end if;

  rank_level := array_position(array['Commoner','Baron','Viscount','Count','Marquise','King','Emperor'],profile.rank);
  if quest.rank_requirement is not null and rank_level < array_position(array['Commoner','Baron','Viscount','Count','Marquise','King','Emperor'],quest.rank_requirement) then
    raise exception 'Rank requirement not met';
  end if;
  if quest.required_permission is not null and not exists(
    select 1 from public.member_permissions
    where member_id=p_member_id and permission=quest.required_permission and granted=true
  ) then raise exception 'Permission required'; end if;

  if p_action='accept' then
    insert into public.member_world_quests(member_id,quest_id,quest_key,status,progress)
    values(p_member_id,quest.id,quest.quest_key,'active',0)
    on conflict(member_id,quest_id) do update
      set status=case when public.member_world_quests.status='abandoned' then 'active' else public.member_world_quests.status end,
          progress=case when public.member_world_quests.status='abandoned' then 0 else public.member_world_quests.progress end,
          accepted_at=case when public.member_world_quests.status='abandoned' then now() else public.member_world_quests.accepted_at end,
          completed_at=case when public.member_world_quests.status='abandoned' then null else public.member_world_quests.completed_at end,
          claimed_at=case when public.member_world_quests.status='abandoned' then null else public.member_world_quests.claimed_at end,
          updated_at=now()
    returning * into progress_row;
    return jsonb_build_object('questKey',quest.quest_key,'status',progress_row.status,'progress',progress_row.progress);
  end if;

  select * into progress_row
  from public.member_world_quests
  where member_id=p_member_id and quest_id=quest.id
  for update;
  if not found then raise exception 'Quest not accepted'; end if;

  if p_action='abandon' then
    if progress_row.status not in ('active','completed') then raise exception 'Quest not active'; end if;
    update public.member_world_quests
      set status='abandoned',updated_at=now()
      where member_id=p_member_id and quest_id=quest.id
      returning * into progress_row;
    return jsonb_build_object('questKey',quest.quest_key,'status',progress_row.status,'progress',progress_row.progress);
  end if;

  if p_action='claim' then
    if progress_row.status='active' then
      perform public.sync_world_quest_progress(p_member_id);
      select * into progress_row from public.member_world_quests
      where member_id=p_member_id and quest_id=quest.id for update;
    end if;
    if progress_row.status<>'completed' then raise exception 'Objective not complete'; end if;

    update public.member_world_profiles
      set soul_tribute=soul_tribute+quest.reward_tribute,updated_at=now()
      where member_id=p_member_id
      returning * into profile;

    update public.member_world_quests
      set status='claimed',claimed_at=now(),updated_at=now()
      where member_id=p_member_id and quest_id=quest.id
      returning * into progress_row;

    insert into public.member_achievements(member_id,achievement_key,title,description)
      values(p_member_id,'quest:'||quest.quest_key,quest.title,'Completed the Netherworld quest: '||quest.title)
      on conflict(member_id,achievement_key) do nothing;

    return jsonb_build_object(
      'questKey',quest.quest_key,'status',progress_row.status,'progress',progress_row.progress,
      'rewardTribute',quest.reward_tribute,'soulTribute',profile.soul_tribute
    );
  end if;

  raise exception 'Invalid quest action';
end;
$$;

revoke all on function public.sync_world_quest_progress(uuid) from public, anon, authenticated;
revoke all on function public.resolve_world_quest(uuid,text,text) from public, anon, authenticated;
grant execute on function public.sync_world_quest_progress(uuid) to service_role;
grant execute on function public.resolve_world_quest(uuid,text,text) to service_role;

insert into public.world_quests(
  quest_key,title,description,location,objective_type,objective_location,objective_interaction,
  objective_target,reward_tribute,sort_order,metadata
) values
('village_whispers','Whispers Beneath the Eaves',
 'Speak with the village inhabitants and learn what the living dare not say aloud.',
 'village','interaction_count','village','talk',3,18,10,'{"chapter":"village"}'::jsonb),
('blackthorn_traces','Traces in Blackthorn',
 'Investigate the forest until three signs reveal who has been moving through the thorn veil.',
 'forest','interaction_count','forest','investigate',3,28,20,'{"chapter":"forest"}'::jsonb),
('shrine_offerings','The Shrine Remembers',
 'Make an offering at the Shrine and let the ledger remember your devotion.',
 'shrine','sacrifice_count','shrine','sacrifice',1,35,30,'{"chapter":"shrine"}'::jsonb)
on conflict(quest_key) do nothing;

-- Keep the quest key copied from the canonical quest row for durable client reads.
update public.member_world_quests mwq
set quest_key=wq.quest_key
from public.world_quests wq
where mwq.quest_id=wq.id and mwq.quest_key is distinct from wq.quest_key;

-- Optional clean-slate reset also clears persistent quest state.
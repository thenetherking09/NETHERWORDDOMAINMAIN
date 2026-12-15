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


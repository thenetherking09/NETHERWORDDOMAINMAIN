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

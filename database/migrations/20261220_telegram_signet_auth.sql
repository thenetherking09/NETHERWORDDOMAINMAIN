-- Telegram Signet identity mapping.
-- Run once in Supabase SQL Editor after deploying the Telegram auth code.
-- Existing member records and the canonical 39-table schema are preserved.

begin;

create table if not exists public.telegram_identity_links (
  telegram_user_id bigint primary key check (telegram_user_id > 0),
  member_id uuid not null unique references auth.users(id) on delete cascade,
  username text,
  first_name text,
  last_name text,
  photo_url text,
  linked_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

alter table public.telegram_identity_links enable row level security;

revoke all on table public.telegram_identity_links from public, anon, authenticated;
grant all on table public.telegram_identity_links to service_role;

comment on table public.telegram_identity_links is
  'Private server-managed mapping from verified Telegram identities to Supabase Auth members. No client roles have access.';

commit;

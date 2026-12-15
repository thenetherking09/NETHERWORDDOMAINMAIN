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

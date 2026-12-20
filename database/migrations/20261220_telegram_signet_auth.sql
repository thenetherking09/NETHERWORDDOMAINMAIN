-- Telegram Signet identities and private bot operations audit.
-- Apply once after the matching application code is deployed.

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

create table if not exists public.telegram_operations_events (
  id bigint generated always as identity primary key,
  update_id bigint not null unique,
  chat_id bigint not null,
  chat_type text not null check (chat_type in ('private','group','supergroup','channel')),
  chat_title text,
  actor_user_id bigint,
  actor_name text,
  actor_username text,
  message_id bigint not null,
  event_type text not null check (event_type in ('direct_message','contact','purchase_submission','group_mention','channel_submission')),
  media_type text,
  telegram_file_id text,
  file_name text,
  message_text text,
  occurred_at timestamptz not null,
  recorded_at timestamptz not null default now()
);

create index if not exists telegram_operations_events_occurred_at_idx
  on public.telegram_operations_events (occurred_at desc);
create index if not exists telegram_operations_events_chat_id_idx
  on public.telegram_operations_events (chat_id, occurred_at desc);

alter table public.telegram_operations_events enable row level security;
revoke all on table public.telegram_operations_events from public, anon, authenticated;
grant all on table public.telegram_operations_events to service_role;

comment on table public.telegram_identity_links is
  'Private server-managed mapping from verified Telegram identities to Supabase Auth members. No client roles have access.';
comment on table public.telegram_operations_events is
  'Private metadata audit of messages relevant to the owner in bot DMs and explicitly allowlisted Telegram chats. Media bytes are not copied or downloaded.';

commit;

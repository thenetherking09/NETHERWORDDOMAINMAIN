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

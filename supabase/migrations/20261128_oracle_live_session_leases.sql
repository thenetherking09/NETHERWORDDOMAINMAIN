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

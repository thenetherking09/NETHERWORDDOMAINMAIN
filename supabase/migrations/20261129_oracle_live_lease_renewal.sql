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
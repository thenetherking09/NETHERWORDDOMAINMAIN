-- Netherworld Castle completion migration
-- Reviewed against the live schema on 2026-12-19.
-- Run manually after taking a database backup. This script preserves legacy
-- records; it retires their active gameplay paths instead of deleting them.
-- The Emperor is NOT assigned by this migration. Founder binding requires the
-- exact Signet and the separate NETHER_EMPEROR_BOOTSTRAP_KEY server secret.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '90s';

-- ---------------------------------------------------------------------------
-- 1. Identity and sovereign invariants
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (
    select 1
    from public.members
    group by lower(trim(signet))
    having count(*) > 1
  ) then
    raise exception 'Cannot add case-insensitive Signet uniqueness: duplicate normalized Signets exist. Resolve duplicates first.';
  end if;
end;
$$;

create unique index if not exists members_signet_case_insensitive_uidx
  on public.members (lower(trim(signet)));

drop index if exists public.member_world_profiles_single_emperor_uidx;
create unique index if not exists member_world_profiles_single_emperor_uidx
  on public.member_world_profiles (rank)
  where rank = 'Emperor' and title_code = 'emperor';

create unique index if not exists member_world_profiles_single_empress_uidx
  on public.member_world_profiles (title_code)
  where title_code = 'empress';

create or replace function public.enforce_configured_emperor_profile()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_sovereign uuid;
begin
  select sovereign_member_id into v_sovereign
  from public.castle_authority_config
  where id = 1;

  if new.rank = 'Emperor' and new.title_code = 'emperor'
     and v_sovereign is distinct from new.member_id then
    raise exception 'Only the configured sovereign member may hold the Emperor title.';
  end if;

  if new.rank = 'Emperor' and new.title_code = 'empress'
     and (v_sovereign is null or v_sovereign = new.member_id) then
    raise exception 'The Empress may only be appointed after the Emperor is bound, and cannot be the sovereign.';
  end if;

  if new.rank = 'Emperor' and new.title_code not in ('emperor','empress') then
    raise exception 'The Emperor tier requires the Emperor or Empress title.';
  end if;

  if new.title_code in ('emperor','empress') and new.rank <> 'Emperor' then
    raise exception 'Emperor-tier titles must remain on the Emperor rank.';
  end if;

  if tg_op = 'UPDATE'
     and old.rank = 'Emperor' and old.title_code = 'emperor'
     and v_sovereign = old.member_id
     and (new.rank <> 'Emperor' or new.title_code <> 'emperor') then
    raise exception 'The configured Emperor rank and title are immutable.';
  end if;

  return new;
end;
$$;

drop trigger if exists castle_enforce_configured_emperor_profile on public.member_world_profiles;
create constraint trigger castle_enforce_configured_emperor_profile
after insert or update on public.member_world_profiles
deferrable initially deferred
for each row execute function public.enforce_configured_emperor_profile();

-- A member's assigned rank determines the floor of their noble chamber.
-- Chamber of Souls remains a separate private basement space.
create or replace function public.enforce_member_rank_floor()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_expected_floor integer;
begin
  v_expected_floor := case
    when new.rank = 'Emperor' then 3
    when new.rank in ('King','Duke','Marquis') then 2
    else 1
  end;

  if new.floor_number is distinct from v_expected_floor then
    raise exception 'Rank % belongs on floor %, not floor %.', new.rank, v_expected_floor, new.floor_number;
  end if;

  return new;
end;
$$;

update public.member_world_profiles
set floor_number = case
  when rank = 'Emperor' then 3
  when rank in ('King','Duke','Marquis') then 2
  else 1
end
where floor_number is distinct from case
  when rank = 'Emperor' then 3
  when rank in ('King','Duke','Marquis') then 2
  else 1
end;

drop trigger if exists castle_enforce_member_rank_floor on public.member_world_profiles;
create trigger castle_enforce_member_rank_floor
before insert or update of rank, floor_number on public.member_world_profiles
for each row execute function public.enforce_member_rank_floor();


create or replace function public.enforce_canonical_sovereign_config()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_signet text;
  v_status text;
  v_banned boolean;
  v_rank text;
  v_title_code text;
begin
  if tg_op = 'UPDATE'
     and old.sovereign_member_id is not null
     and new.sovereign_member_id is distinct from old.sovereign_member_id then
    raise exception 'The configured Emperor is immutable; sovereign authority cannot be transferred.';
  end if;

  if new.sovereign_member_id is null then
    return new;
  end if;

  select m.signet, m.status, m.is_banned, p.rank, p.title_code
    into v_signet, v_status, v_banned, v_rank, v_title_code
  from public.members m
  join public.member_world_profiles p on p.member_id = m.id
  where m.id = new.sovereign_member_id;

  if not found then
    raise exception 'The sovereign must be an existing member with a castle profile.';
  end if;

  if v_signet <> 'NETHERWORLD DOMAIN EMPEROR' then
    raise exception 'Only the exact Signet NETHERWORLD DOMAIN EMPEROR may be configured as sovereign.';
  end if;
  if v_status <> 'active' or v_banned then
    raise exception 'The sovereign Signet must belong to an active, non-banned member.';
  end if;
  if v_rank <> 'Emperor' or v_title_code <> 'emperor' then
    raise exception 'The configured sovereign must hold the Emperor rank and Emperor title.';
  end if;

  return new;
end;
$$;

drop trigger if exists castle_validate_sovereign_config on public.castle_authority_config;
create trigger castle_validate_sovereign_config
before insert or update of sovereign_member_id
on public.castle_authority_config
for each row execute function public.enforce_canonical_sovereign_config();

create or replace function public.protect_canonical_emperor_signet()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
begin
  if exists (
    select 1 from public.castle_authority_config c
    where c.id = 1 and c.sovereign_member_id = old.id
  ) then
    if new.signet <> 'NETHERWORLD DOMAIN EMPEROR' then
      raise exception 'The Emperor Signet is immutable.';
    end if;
    if new.status <> 'active' or new.is_banned then
      raise exception 'The active Emperor cannot be deactivated or banned.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_canonical_emperor_signet_trigger on public.members;
create trigger protect_canonical_emperor_signet_trigger
before update of signet, status, is_banned
on public.members
for each row execute function public.protect_canonical_emperor_signet();

-- These bootstrap RPCs are service-role-only. The application additionally
-- requires the one-time server-side bootstrap key before calling the RPC.
revoke all on function public.castle_bind_sovereign(uuid, text) from public, anon, authenticated;
revoke all on function public.castle_bootstrap_sovereign(uuid, text) from public, anon, authenticated;
grant execute on function public.castle_bind_sovereign(uuid, text) to service_role;
grant execute on function public.castle_bootstrap_sovereign(uuid, text) to service_role;
alter function public.castle_bind_sovereign(uuid, text)
  set search_path = pg_catalog, public;

-- ---------------------------------------------------------------------------
-- 2. Personal Chamber of Souls: one private basement chamber per member
-- ---------------------------------------------------------------------------

create or replace function public.ensure_member_personal_chamber()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_profile public.member_world_profiles;
  v_theme text;
  v_name text;
begin
  select * into v_profile
  from public.member_world_profiles
  where member_id = new.id;

  if not found then
    return new;
  end if;

  v_theme := case v_profile.rank
    when 'Emperor' then 'imperial'
    when 'King' then 'royal'
    when 'Duke' then 'duke'
    when 'Marquis' then 'marquis'
    when 'Count' then 'count'
    when 'Viscount' then 'viscount'
    when 'Baron' then 'baron'
    else 'common'
  end;

  v_name := case
    when nullif(trim(v_profile.chamber), '') is null
      or v_profile.chamber = 'Unchosen Chamber'
    then coalesce(nullif(trim(new.display_name), ''), 'Member') || '''s Chamber'
    else v_profile.chamber
  end;

  insert into public.castle_chambers (
    owner_id, chamber_key, display_name, floor_number, theme_tier,
    visibility_state, rank_requirement, access_policy, invitation_policy, status
  ) values (
    new.id, 'member:' || new.id::text, v_name, 0, v_theme,
    'DISCOVERABLE_LOCKED', null, 'OWNER_AND_INVITED', 'OWNER', 'active'
  )
  on conflict (chamber_key) do nothing;

  return new;
end;
$$;

drop trigger if exists members_create_personal_castle_chamber on public.members;
drop trigger if exists zz_members_create_personal_castle_chamber on public.members;
create trigger zz_members_create_personal_castle_chamber
after insert on public.members
for each row execute function public.ensure_member_personal_chamber();

insert into public.castle_chambers (
  owner_id, chamber_key, display_name, floor_number, theme_tier,
  visibility_state, rank_requirement, access_policy, invitation_policy, status
)
select
  m.id,
  'member:' || m.id::text,
  case
    when nullif(trim(p.chamber), '') is null or p.chamber = 'Unchosen Chamber'
      then coalesce(nullif(trim(m.display_name), ''), 'Member') || '''s Chamber'
    else p.chamber
  end,
  0,
  case p.rank
    when 'Emperor' then 'imperial'
    when 'King' then 'royal'
    when 'Duke' then 'duke'
    when 'Marquis' then 'marquis'
    when 'Count' then 'count'
    when 'Viscount' then 'viscount'
    when 'Baron' then 'baron'
    else 'common'
  end,
  'DISCOVERABLE_LOCKED', null, 'OWNER_AND_INVITED', 'OWNER', 'active'
from public.members m
join public.member_world_profiles p on p.member_id = m.id
where m.status = 'active' and not m.is_banned
on conflict (chamber_key) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Rank capacities and floor circulation
-- ---------------------------------------------------------------------------

insert into public.castle_rank_capacity (rank_code, title_gender, capacity, enabled)
values
  ('Commoner','male',null,true),
  ('Baron','male',5000,true),
  ('Viscount','male',2500,true),
  ('Count','male',1000,true),
  ('Marquis','male',500,true),
  ('Duke','male',250,true),
  ('King','male',100,true),
  ('Emperor','male',1,true)
on conflict (rank_code, title_gender) do update
set capacity = excluded.capacity, enabled = excluded.enabled, updated_at = now();

-- Female and neutral capacity rows remain independently configurable. Missing
-- rows are added with sensible initial defaults without overwriting any values
-- already configured by the Emperor.
insert into public.castle_rank_capacity (rank_code, title_gender, capacity, enabled)
values
  ('Commoner','female',null,true), ('Baron','female',5000,true),
  ('Viscount','female',2500,true), ('Count','female',1000,true),
  ('Marquis','female',500,true), ('Duke','female',250,true),
  ('King','female',100,true), ('Emperor','female',1,true),
  ('Commoner','neutral',null,true), ('Baron','neutral',5000,true),
  ('Viscount','neutral',2500,true), ('Count','neutral',1000,true),
  ('Marquis','neutral',500,true), ('Duke','neutral',250,true),
  ('King','neutral',100,true), ('Emperor','neutral',0,false)
on conflict (rank_code, title_gender) do nothing;

insert into public.castle_titles
  (title_code, rank_code, title_gender, display_title, enabled)
values
  ('emperor','Emperor','male','Emperor',true),
  ('empress','Emperor','female','Empress',true),
  ('king','King','male','King',true),
  ('queen','King','female','Queen',true),
  ('duke','Duke','male','Duke',true),
  ('duchess','Duke','female','Duchess',true),
  ('marquis','Marquis','male','Marquis',true),
  ('marchioness','Marquis','female','Marchioness',true),
  ('count','Count','male','Count',true),
  ('countess','Count','female','Countess',true),
  ('viscount','Viscount','male','Viscount',true),
  ('viscountess','Viscount','female','Viscountess',true),
  ('baron','Baron','male','Baron',true),
  ('baroness','Baron','female','Baroness',true),
  ('commoner','Commoner','neutral','Commoner',true)
on conflict (title_code) do nothing;

-- Empress shares the Emperor tier but is not the configured sovereign.
-- Her independent female capacity and chamber.imperial permission grant
-- Imperial residence only; they never confer ADMIN_* authority.
update public.castle_titles
set rank_code = 'Emperor', title_gender = 'female', display_title = 'Empress', enabled = true
where title_code = 'empress';

do $$
declare
  v_sovereign uuid;
begin
  select sovereign_member_id into v_sovereign
  from public.castle_authority_config
  where id = 1;

  if v_sovereign is null and exists (
    select 1 from public.member_world_profiles
    where title_code = 'empress' and rank <> 'Emperor'
  ) then
    raise exception 'A legacy Empress cannot precede the configured Emperor. Resolve the appointment before continuing.';
  end if;

  update public.member_world_profiles
  set rank = 'Emperor', floor_number = 3, updated_at = now()
  where title_code = 'empress' and rank <> 'Emperor';

  insert into public.member_permissions (
    member_id, permission, granted, metadata, granted_by,
    granted_by_member_id, revoked_at, expires_at, updated_at
  )
  select member_id, 'chamber.imperial', true,
         jsonb_build_object('reason','Empress appointment; Third Floor residence only'),
         'emperor', v_sovereign, null, null, now()
  from public.member_world_profiles
  where title_code = 'empress'
  on conflict (member_id, permission) do update set
    granted = true,
    metadata = excluded.metadata,
    granted_by = excluded.granted_by,
    granted_by_member_id = excluded.granted_by_member_id,
    revoked_at = null,
    expires_at = null,
    updated_at = now();
end;
$$;


-- The Gallery Wing is available to signed-in members; upper noble chambers
-- remain protected by their own chamber/rank policies. The Third Floor is
-- restricted by the explicit chamber.imperial permission, never generic admin.
update public.castle_access_points
set access_policy = 'SIGNET',
    required_rank = 'Commoner',
    required_permission = null,
    security_level = 'NORMAL',
    updated_at = now()
where access_key in ('f1-f2-grand-stair','f2-f1-grand-stair');

update public.castle_access_points
set access_policy = 'PERMISSION',
    required_rank = null,
    required_permission = 'chamber.imperial',
    security_level = 'IMPERIAL',
    updated_at = now()
where access_key in ('f1-f3-staff-service-stair','f3-f1-staff-service-stair');

update public.castle_access_points
set access_policy = 'PERMISSION',
    required_rank = null,
    required_permission = 'chamber.imperial',
    security_level = 'IMPERIAL',
    updated_at = now()
where access_key in ('f2-f3-imperial-threshold','f3-f2-imperial-threshold');


-- Rank/title grants update the profile's floor, but the personal Chamber of
-- Souls always remains in the basement. Empress is a distinct appointment:
-- third-floor residence, without sovereign identity or authority.
create or replace function public.castle_assign_rank(
  p_actor_id uuid,
  p_target_id uuid,
  p_rank text,
  p_title_code text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  target public.members;
  profile public.member_world_profiles;
  title_row public.castle_titles;
  cap integer;
  current_count integer;
  event_id bigint;
  decree_id uuid;
  previous jsonb;
  next_values jsonb;
  target_floor smallint;
  chamber_theme text;
begin
  if not public.castle_is_sovereign(p_actor_id) then
    raise exception 'Only the Emperor may grant noble rank or title';
  end if;
  if p_rank not in ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor') then
    raise exception 'Invalid rank';
  end if;

  select * into target from public.members where id = p_target_id for update;
  if not found then raise exception 'Member not found'; end if;
  if target.status <> 'active' or target.is_banned then
    raise exception 'Inactive or banned members cannot receive a rank';
  end if;

  if public.castle_is_sovereign(p_target_id)
     and (p_rank <> 'Emperor' or p_title_code <> 'emperor') then
    raise exception 'The sovereign cannot be demoted or retitled as Empress';
  end if;
  if p_rank = 'Emperor' and p_title_code = 'emperor'
     and not public.castle_is_sovereign(p_target_id) then
    raise exception 'Only the configured sovereign may hold the Emperor title';
  end if;
  if p_rank = 'Emperor' and p_title_code not in ('emperor','empress') then
    raise exception 'The Emperor tier requires the Emperor or Empress title';
  end if;
  if p_title_code = 'empress'
     and (public.castle_is_sovereign(p_target_id) or p_rank <> 'Emperor') then
    raise exception 'The Empress must be appointed on the Emperor tier and cannot be the sovereign';
  end if;
  if p_title_code = 'emperor' and p_rank <> 'Emperor' then
    raise exception 'The Emperor title must remain on the Emperor tier';
  end if;

  select * into profile
  from public.member_world_profiles
  where member_id = p_target_id
  for update;
  if not found then raise exception 'Member profile not found'; end if;

  select * into title_row
  from public.castle_titles
  where title_code = p_title_code
    and enabled = true
    and rank_code = p_rank;
  if not found then raise exception 'Title does not match the selected rank'; end if;

  select capacity into cap
  from public.castle_rank_capacity
  where rank_code = case when p_title_code = 'empress' then 'Emperor' else p_rank end
    and title_gender = title_row.title_gender
    and enabled = true
  for update;
  if not found then raise exception 'Rank capacity is disabled'; end if;

  if cap is not null then
    if p_title_code = 'empress' then
      select count(*) into current_count
      from public.member_world_profiles
      where title_code = 'empress'
        and member_id <> p_target_id;
    else
      select count(*) into current_count
      from public.member_world_profiles
      where rank = p_rank
        and title_gender = title_row.title_gender
        and member_id <> p_target_id;
    end if;
    if current_count >= cap then raise exception 'Rank capacity has been reached'; end if;
  end if;

  target_floor := case
    when p_title_code = 'empress' then 3
    when p_rank in ('Emperor') then 3
    when p_rank in ('King','Duke','Marquis') then 2
    else 1
  end;

  chamber_theme := case
    when p_title_code = 'empress' then 'imperial'
    when p_rank = 'Emperor' then 'imperial'
    when p_rank = 'King' then 'royal'
    when p_rank = 'Duke' then 'duke'
    when p_rank = 'Marquis' then 'marquis'
    when p_rank = 'Count' then 'count'
    when p_rank = 'Viscount' then 'viscount'
    when p_rank = 'Baron' then 'baron'
    else 'common'
  end;

  previous := jsonb_build_object(
    'rank', profile.rank, 'title', profile.title,
    'titleCode', profile.title_code, 'gender', profile.title_gender,
    'floor', profile.floor_number
  );

  update public.member_world_profiles
  set rank = p_rank,
      title = title_row.display_title,
      title_code = p_title_code,
      title_gender = title_row.title_gender,
      floor_number = target_floor,
      updated_at = now()
  where member_id = p_target_id;

  -- The Empress receives explicit Imperial Sanctum access only. This is a
  -- chamber-access permission, not sovereign identity or admin authority.
  if p_title_code = 'empress' then
    insert into public.member_permissions (
      member_id, permission, granted, metadata, granted_by,
      granted_by_member_id, revoked_at, expires_at, updated_at
    ) values (
      p_target_id, 'chamber.imperial', true,
      jsonb_build_object('reason','Empress appointment; Third Floor residence only'),
      'emperor', p_actor_id, null, null, now()
    )
    on conflict (member_id, permission) do update set
      granted = true,
      metadata = excluded.metadata,
      granted_by = excluded.granted_by,
      granted_by_member_id = excluded.granted_by_member_id,
      revoked_at = null,
      expires_at = null,
      updated_at = now();
  elsif profile.title_code = 'empress' then
    update public.member_permissions
    set granted = false,
        revoked_at = now(),
        updated_at = now()
    where member_id = p_target_id
      and permission = 'chamber.imperial'
      and metadata->>'reason' = 'Empress appointment; Third Floor residence only';
  end if;

  insert into public.castle_chambers (
    owner_id, chamber_key, display_name, floor_number, theme_tier,
    visibility_state, rank_requirement, access_policy, invitation_policy, status
  ) values (
    p_target_id,
    'member:' || p_target_id::text,
    coalesce(nullif(trim(profile.chamber),''), coalesce(nullif(trim(target.display_name),''),'Member') || '''s Chamber'),
    0,
    chamber_theme,
    'DISCOVERABLE_LOCKED',
    null,
    'OWNER_AND_INVITED',
    case when p_rank = 'Emperor' then 'SOVEREIGN' else 'OWNER' end,
    'active'
  )
  on conflict (chamber_key) do nothing;

  update public.castle_chambers
  set floor_number = 0,
      theme_tier = chamber_theme,
      rank_requirement = null,
      invitation_policy = case when p_rank = 'Emperor' then 'SOVEREIGN' else 'OWNER' end,
      updated_at = now()
  where owner_id = p_target_id
    and chamber_key = 'member:' || p_target_id::text;

  next_values := jsonb_build_object(
    'rank', p_rank, 'title', title_row.display_title,
    'titleCode', p_title_code, 'gender', title_row.title_gender,
    'floor', target_floor, 'personalChamberFloor', 0
  );

  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
  values (
    'rank_title_granted',
    case when p_rank in ('King','Emperor') or p_title_code = 'empress' then 'IMPERIAL' else 'MAJOR' end,
    p_actor_id,p_target_id,
    jsonb_build_object('previous',previous,'new',next_values)
  ) returning id into event_id;

  insert into public.imperial_decrees(
    actor_id,target_id,action,previous_values,new_values,reason,realm_event_id
  ) values (
    p_actor_id,p_target_id,'RANK_TITLE_GRANTED',previous,next_values,
    left(coalesce(p_reason,''),1000),event_id
  ) returning id into decree_id;

  insert into public.castle_audit_log(
    actor_id,target_id,action,previous_values,new_values,reason,source,decree_id,event_id
  ) values (
    p_actor_id,p_target_id,'RANK_TITLE_GRANTED',previous,next_values,
    left(coalesce(p_reason,''),1000),'api',decree_id,event_id
  );

  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
  values (
    p_target_id,event_id,'rank','A noble decree has been issued',
    'You are now ' || title_row.display_title || '. Your assigned castle floor has been updated.'
  );

  return jsonb_build_object(
    'memberId',p_target_id,'rank',p_rank,'title',title_row.display_title,
    'floor',target_floor,'personalChamberFloor',0,'eventId',event_id,'decreeId',decree_id
  );
end;
$function$;

revoke all on function public.castle_assign_rank(uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.castle_assign_rank(uuid,uuid,text,text,text) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Access-aware staff directions and natural role-based dialogue
-- ---------------------------------------------------------------------------

create or replace function public.castle_can_route_to_access_point(
  p_member_id uuid,
  p_access_key text
)
returns boolean
language plpgsql
stable
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_point public.castle_access_points;
  v_profile public.member_world_profiles;
  v_allowed boolean := false;
  v_chamber public.castle_chambers;
begin
  if p_member_id is null or nullif(trim(coalesce(p_access_key,'')), '') is null then
    return false;
  end if;

  select * into v_point
  from public.castle_access_points
  where access_key = trim(p_access_key) and active = true;

  if not found then return false; end if;
  if not exists (
    select 1 from public.members
    where id = p_member_id and status = 'active' and not is_banned
  ) then return false; end if;
  if public.castle_is_sovereign(p_member_id) then return true; end if;

  select * into v_profile
  from public.member_world_profiles
  where member_id = p_member_id;

  if not found then return false; end if;

  case v_point.access_policy
    when 'OPEN' then v_allowed := true;
    when 'SIGNET' then v_allowed := (not v_point.signet_required or p_member_id is not null);
    when 'RANK' then
      v_allowed := v_point.required_rank is not null
        and public.castle_rank_level(v_profile.rank) >= public.castle_rank_level(v_point.required_rank);
    when 'PERMISSION' then
      v_allowed := v_point.required_permission is not null
        and public.castle_has_permission(p_member_id, v_point.required_permission);
    when 'OWNER' then
      if v_point.chamber_key like 'member:%' then
        v_allowed := v_point.chamber_key = 'member:' || p_member_id::text;
      else
        select * into v_chamber from public.castle_chambers
        where chamber_key = v_point.chamber_key and status = 'active';
        v_allowed := found and v_chamber.owner_id = p_member_id;
      end if;
    when 'OWNER_OR_INVITED' then
      select * into v_chamber from public.castle_chambers
      where chamber_key = v_point.chamber_key and status = 'active';
      v_allowed := found and public.castle_can_access_chamber(p_member_id, v_chamber.id);
    when 'SOVEREIGN' then v_allowed := public.castle_is_sovereign(p_member_id);
    when 'STAFF' then v_allowed := public.castle_has_permission(p_member_id, 'ADMIN_CHAMBERS');
    else v_allowed := false;
  end case;

  if v_allowed and v_point.required_rank is not null then
    v_allowed := public.castle_rank_level(v_profile.rank) >= public.castle_rank_level(v_point.required_rank);
  end if;
  if v_allowed and v_point.required_permission is not null then
    v_allowed := public.castle_has_permission(p_member_id, v_point.required_permission);
  end if;

  return coalesce(v_allowed,false);
end;
$$;

-- Check whether a member may be directed to a destination. Unlike passage
-- validation, this deliberately does not require physical threshold presence.
create or replace function public.castle_can_route_to_access_point(
  p_member_id uuid,
  p_access_key text
)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $function$
declare
  point public.castle_access_points;
  profile public.member_world_profiles;
  chamber public.castle_chambers;
  allowed boolean := false;
begin
  if p_member_id is null or nullif(trim(p_access_key), '') is null then
    return false;
  end if;
  if not exists (
    select 1 from public.members
    where id = p_member_id and status = 'active' and is_banned = false
  ) then
    return false;
  end if;

  select * into point
  from public.castle_access_points
  where access_key = trim(p_access_key) and active = true;
  if not found then return false; end if;

  select * into profile
  from public.member_world_profiles
  where member_id = p_member_id;
  if not found then return false; end if;

  if public.castle_is_sovereign(p_member_id) then
    return true;
  end if;

  case point.access_policy
    when 'OPEN' then allowed := true;
    when 'SIGNET' then allowed := not point.signet_required or p_member_id is not null;
    when 'RANK' then
      allowed := point.required_rank is not null
        and public.castle_rank_level(profile.rank) >= public.castle_rank_level(point.required_rank);
    when 'PERMISSION' then
      allowed := point.required_permission is not null
        and public.castle_has_permission(p_member_id, point.required_permission);
    when 'OWNER' then
      if point.chamber_key like 'member:%' then
        allowed := point.chamber_key = 'member:' || p_member_id::text;
      else
        select * into chamber from public.castle_chambers
        where chamber_key = point.chamber_key and status = 'active';
        allowed := found and chamber.owner_id = p_member_id;
      end if;
    when 'OWNER_OR_INVITED' then
      select * into chamber from public.castle_chambers
      where chamber_key = point.chamber_key and status = 'active';
      if found then
        allowed := public.castle_can_access_chamber(p_member_id, chamber.id);
      end if;
    when 'SOVEREIGN' then
      allowed := public.castle_is_sovereign(p_member_id);
    when 'STAFF' then
      allowed := public.castle_has_permission(p_member_id, 'ADMIN_CHAMBERS');
    else
      allowed := false;
  end case;

  if allowed and point.required_rank is not null
     and public.castle_rank_level(profile.rank) < public.castle_rank_level(point.required_rank) then
    allowed := false;
  end if;
  if allowed and point.required_permission is not null
     and not public.castle_has_permission(p_member_id, point.required_permission) then
    allowed := false;
  end if;
  return allowed;
end;
$function$;

revoke all on function public.castle_can_route_to_access_point(uuid, text) from public, anon, authenticated;
grant execute on function public.castle_can_route_to_access_point(uuid, text) to service_role;

create or replace function public.resolve_castle_staff_interaction(
  p_member_id uuid,
  p_location text,
  p_npc_id uuid,
  p_interaction text
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_npc public.world_npcs;
  v_profile public.member_world_profiles;
  v_role text;
  v_destination text;
  v_directions text;
  v_access_key text;
  v_message text;
  v_address text;
begin
  if p_member_id is null or p_npc_id is null then
    raise exception 'A valid member and staff member are required';
  end if;

  if p_location not in (
    'castle_gate','grand_hall','oracle_walkway','envoy_walkway',
    'community_hall','gallery_wing','chamber_of_souls','imperial_sanctum'
  ) then
    raise exception 'Invalid castle location';
  end if;

  if p_interaction not in ('talk','help','navigate') then
    raise exception 'Only conversation, assistance, and castle directions are available';
  end if;

  if not exists (
    select 1 from public.members
    where id = p_member_id and status = 'active' and is_banned = false
  ) then
    raise exception 'Member not active';
  end if;

  select * into v_profile
  from public.member_world_profiles
  where member_id = p_member_id;
  if not found then raise exception 'Member profile not found'; end if;

  select * into v_npc
  from public.world_npcs
  where id = p_npc_id and location = p_location and active = true
  for update;
  if not found then raise exception 'Castle staff member not found'; end if;

  if not coalesce(p_interaction = any(v_npc.available_actions), false) then
    raise exception 'This staff member does not provide that service';
  end if;
  if v_npc.rank_requirement is not null
     and public.castle_rank_level(v_profile.rank) < public.castle_rank_level(v_npc.rank_requirement) then
    raise exception 'This staff member serves a restricted chamber';
  end if;
  if v_npc.required_permission is not null
     and not public.castle_has_permission(p_member_id, v_npc.required_permission) then
    raise exception 'Permission required';
  end if;

  v_role := coalesce(v_npc.metadata->>'role', v_npc.staff_role, 'castle_staff');
  v_destination := nullif(v_npc.metadata->>'destination', '');
  v_directions := nullif(v_npc.metadata->>'directions', '');
  v_access_key := nullif(v_npc.metadata->>'destination_access_key', '');

  v_address := case
    when v_profile.title = 'Empress' then 'Your Imperial Majesty'
    when v_profile.rank = 'Emperor' then 'Your Imperial Majesty'
    when v_profile.title in ('Queen','King') then 'Your Majesty'
    when v_profile.title in ('Duchess','Duke') then 'Your Grace'
    when v_profile.title in ('Marchioness','Marquis') then 'Your Lordship'
    when v_profile.title in ('Countess','Viscountess','Baroness') then 'My Lady'
    when v_profile.title in ('Count','Viscount','Baron') then 'My Lord'
    else 'honoured guest'
  end;

  if p_interaction = 'talk' then
    v_message := case
      when v_role in ('senior_chambermaid','imperial_attendant')
        then v_npc.name || ' inclines their head. "Good day, ' || v_address || '. The household is ready to assist."'
      when v_role in ('gate_guard')
        then v_npc.name || ' gives a measured nod. "The gate is secure, ' || v_address || '. How may I help?"'
      when v_role in ('gallery_attendant','archive_attendant')
        then v_npc.name || ' gestures toward the archive wing. "Welcome, ' || v_address || '. The collections are in order."'
      else v_npc.name || ' offers a courteous greeting to ' || v_address || '.'
    end;
  elsif p_interaction = 'help' then
    v_message := case v_role
      when 'senior_chambermaid' then 'I can assist with guest chambers, household arrangements and chamber service.'
      when 'castle_guide' then 'I can explain the castle floors, public halls and the corridors your Signet is permitted to enter.'
      when 'gate_guard' then 'I can assist with the entrance, the Grand Hall threshold and safe passage through public approaches.'
      when 'gallery_attendant' then 'I can help you find any of the ten Gallery Wing corridors, including the Hall of Fame.'
      when 'archive_attendant' then 'I can locate an archive corridor, explain its collection or guide you through the Hall of Fame.'
      when 'imperial_attendant' then 'I can assist within the Imperial Sanctum. Entry remains governed by the sovereign seal.'
      else 'I can explain the facilities and arrange assistance appropriate to my household duties.'
    end;
  else
    if v_access_key is not null and not public.castle_can_route_to_access_point(p_member_id, v_access_key) then
      v_destination := null;
      v_directions := null;
      v_message := 'That passage is restricted by the castle access rules. I can instead direct you to the Grand Guest Hall or another public corridor.';
    elsif v_destination is null or v_directions is null then
      v_message := 'I can orient you within the castle, but no further route is recorded for this destination.';
    else
      v_message := 'Certainly, ' || v_address || '. ' || v_directions;
    end if;
  end if;

  insert into public.world_interactions(member_id,npc_id,location,interaction,outcome)
  values (
    p_member_id,p_npc_id,p_location,p_interaction,
    jsonb_build_object(
      'message',v_message,'role',v_role,'destination',v_destination,
      'visitorRank',v_profile.rank,'visitorTitle',v_profile.title
    )
  );

  return jsonb_build_object(
    'message',v_message,'npcName',v_npc.name,'role',v_role,
    'location',p_location,'destination',v_destination,'directions',v_directions,
    'visitorRank',v_profile.rank,'visitorTitle',v_profile.title
  );
end;
$$;

revoke all on function public.castle_can_route_to_access_point(uuid,text) from public, anon, authenticated;
grant execute on function public.castle_can_route_to_access_point(uuid,text) to service_role;
revoke all on function public.resolve_castle_staff_interaction(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.resolve_castle_staff_interaction(uuid,text,uuid,text) to service_role;

update public.world_npcs
set metadata = metadata || jsonb_build_object('destination_access_key','f1-f2-grand-stair'),
    updated_at = now()
where staff_role = 'gallery_attendant';

update public.world_npcs
set metadata = metadata || jsonb_build_object('destination_access_key','f2-f3-imperial-threshold'),
    updated_at = now()
where staff_role = 'imperial_attendant';

-- Retire duplicate household entries without deleting their historical rows.
with ranked_staff as (
  select id,
         row_number() over (
           partition by location, coalesce(staff_role, metadata->>'role'), name
           order by created_at asc, id asc
         ) as duplicate_number
  from public.world_npcs
  where active = true
)
update public.world_npcs n
set active = false, updated_at = now()
from ranked_staff r
where r.id = n.id and r.duplicate_number > 1;

-- ---------------------------------------------------------------------------
-- Normalize household placement and deactivate duplicate active seed rows.
-- Old records remain in place for audit/history; only duplicate rows are made inactive.
update public.world_npcs
set location = 'castle_gate',
    assigned_floor = 0,
    home_location = 'castle_gate',
    updated_at = now()
where active = true and staff_role = 'gate_guard'
  and name = 'Captain Rowan, Gate Guard';

update public.world_npcs
set location = 'gallery_wing',
    assigned_floor = 2,
    home_location = 'gallery_wing',
    updated_at = now(),
    metadata = jsonb_set(
      jsonb_set(metadata, '{destination}', to_jsonb('Gallery Wing Corridors'::text), true),
      '{directions}', to_jsonb('The ten Gallery Wing corridors branch from this hall.'::text), true
    )
where active = true and staff_role = 'gallery_attendant'
  and name = 'The Stag-Keeper, Gallery Attendant';

update public.world_npcs
set location = 'imperial_sanctum',
    assigned_floor = 3,
    home_location = 'imperial_sanctum',
    route_profile = 'imperial_staff',
    required_permission = 'chamber.imperial',
    rank_requirement = null,
    updated_at = now()
where active = true and staff_role = 'imperial_attendant'
  and name = 'The Veiled Imperial Attendant';

with ranked_staff as (
  select id,
         row_number() over (
           partition by lower(btrim(name)), location,
             coalesce(metadata->>'role', staff_role, 'castle_staff')
           order by created_at asc, id asc
         ) as row_number
  from public.world_npcs
  where active = true
)
update public.world_npcs npc
set active = false, updated_at = now()
from ranked_staff ranked
where npc.id = ranked.id and ranked.row_number > 1;

create unique index if not exists world_npcs_active_identity_uidx
  on public.world_npcs (
    lower(btrim(name)),
    location,
    coalesce(metadata->>'role', staff_role, 'castle_staff')
  )
  where active = true;

-- 5. Retire RPG economies and reward pools without deleting history
-- ---------------------------------------------------------------------------

update public.world_trade_catalog
set active = false, updated_at = now()
where active = true;

update public.world_npcs
set metadata = metadata - 'legacy_name' - 'permission',
    updated_at = now()
where metadata ? 'legacy_name' or metadata ? 'permission';

-- Keep only approved castle household roles and in-castle locations active.
-- Historical NPC rows remain in place, but no outside/RPG staff can be served.
update public.world_npcs
set available_actions = array(
      select distinct action
      from unnest(coalesce(available_actions, array[]::text[])) as action
      where action = any(array['talk','help','navigate']::text[])
    ),
    updated_at = now()
where active = true
  and location in (
    'castle_gate','grand_hall','oracle_walkway','envoy_walkway',
    'community_hall','gallery_wing','chamber_of_souls','imperial_sanctum'
  )
  and coalesce(staff_role, metadata->>'role', '') in (
    'gate_guard','senior_chambermaid','imperial_attendant','gallery_attendant',
    'archive_attendant','castle_guide','chambermaid','housekeeper',
    'attendant','door_attendant','sentry','guide'
  );

update public.world_npcs
set active = false, updated_at = now()
where active = true
  and (
    location not in (
      'castle_gate','grand_hall','oracle_walkway','envoy_walkway',
      'community_hall','gallery_wing','chamber_of_souls','imperial_sanctum'
    )
    or coalesce(staff_role, metadata->>'role', '') not in (
      'gate_guard','senior_chambermaid','imperial_attendant','gallery_attendant',
      'archive_attendant','castle_guide','chambermaid','housekeeper',
      'attendant','door_attendant','sentry','guide'
    )
    or coalesce(array_length(available_actions,1),0) = 0
  );

update public.gallery_reward_pool
set active = false
where active = true;

update public.member_gallery_cards
set active = false
where active = true;

do $$
begin
  if to_regclass('public.world_quests') is not null then
    execute 'update public.world_quests set active = false where active = true';
  end if;
end;
$$;

-- The old Soul Tribute balances, inventories, quests, and reward records are
-- intentionally retained as historical data. The retired /api/world handler
-- rejects new gameplay actions, and no data is deleted by this migration.

-- Disable obsolete RPC entry points while preserving their function definitions
-- and all historical rows. The active Castle APIs use the castle_* functions.
do $$
declare
  legacy_function record;
begin
  for legacy_function in
    select p.oid::regprocedure as signature
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = any(array[
        'resolve_world_interaction',
        'resolve_world_quest',
        'sacrifice_soul_tribute',
        'sync_world_quest_progress',
        'royal_registry_update_member',
        'purge_expired_admin_sessions'
      ])
  loop
    execute format(
      'revoke execute on function %s from public, anon, authenticated, service_role',
      legacy_function.signature
    );
  end loop;
end;
$$;


-- ---------------------------------------------------------------------------
-- 6. End-to-end encrypted private correspondence
-- ---------------------------------------------------------------------------
-- Only public ECDH keys and AES-GCM ciphertext are stored server-side.
-- Private keys are generated and encrypted in the browser, protected by a
-- user passphrase, and backed up by the member. There is no server-side
-- plaintext message field and no administrator decryption path.

create table if not exists public.castle_member_encryption_keys (
  member_id uuid primary key references public.members(id) on delete cascade,
  public_key text not null,
  key_version integer not null default 1 check (key_version = 1),
  algorithm text not null default 'ECDH-P256' check (algorithm = 'ECDH-P256'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint castle_member_encryption_keys_public_key_length
    check (length(public_key) between 80 and 1024)
);

create table if not exists public.castle_private_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_key text not null,
  participant_low uuid not null references public.members(id) on delete cascade,
  participant_high uuid not null references public.members(id) on delete cascade,
  sender_id uuid not null references public.members(id) on delete cascade,
  recipient_id uuid not null references public.members(id) on delete cascade,
  sender_key_version integer not null default 1 check (sender_key_version = 1),
  recipient_key_version integer not null default 1 check (recipient_key_version = 1),
  sender_public_key text not null,
  recipient_public_key text not null,
  iv text not null,
  ciphertext text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint castle_private_messages_participants_ordered
    check (participant_low < participant_high),
  constraint castle_private_messages_sender_recipient_distinct
    check (sender_id <> recipient_id),
  constraint castle_private_messages_pair_matches
    check (
      (sender_id = participant_low and recipient_id = participant_high)
      or
      (sender_id = participant_high and recipient_id = participant_low)
    ),
  constraint castle_private_messages_conversation_key_matches
    check (conversation_key = participant_low::text || ':' || participant_high::text),
  constraint castle_private_messages_iv_format
    check (iv ~ '^[A-Za-z0-9+/]{16}$'),
  constraint castle_private_messages_ciphertext_format
    check (
      length(ciphertext) between 24 and 90000
      and ciphertext ~ '^[A-Za-z0-9+/]+={0,2}$'
    )
);

create index if not exists castle_private_messages_conversation_idx
  on public.castle_private_messages (conversation_key, created_at asc);
create index if not exists castle_private_messages_inbox_idx
  on public.castle_private_messages (recipient_id, read_at, created_at desc);

alter table public.castle_member_encryption_keys enable row level security;
alter table public.castle_private_messages enable row level security;

revoke all on public.castle_member_encryption_keys from public, anon, authenticated;
revoke all on public.castle_private_messages from public, anon, authenticated;
grant select, insert, update on public.castle_member_encryption_keys to service_role;
grant select, insert, update on public.castle_private_messages to service_role;

commit;

-- NETHERWORLD CASTLE — authority, permissions, chambers and imperial ledger
-- Run AFTER COMPLETE_SCHEMA.sql, MIGRATION_UNIFIED_REALM_2026-11-19.sql,
-- and 20261121_castle_only_refactor.sql.
-- This migration adds functional data structures and server-only RPCs.
-- It preserves existing members and history. It does not reset application data.

begin;

-- ---------------------------------------------------------------------------
-- Canonical rank ladder. Rank is hierarchy; title is the member's display form.
-- ---------------------------------------------------------------------------
alter table public.member_world_profiles
  drop constraint if exists member_world_profiles_rank_check;

update public.member_world_profiles
set rank = 'Marquis'
where rank = 'Marquise';

alter table public.member_world_profiles
  add constraint member_world_profiles_rank_check
  check (rank in ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor'));

alter table public.member_world_profiles
  add column if not exists title_gender text not null default 'male'
    check (title_gender in ('male','female','neutral')),
  add column if not exists title_code text,
  add column if not exists floor_number smallint not null default 1
    check (floor_number between 0 and 3);

-- Keep NPC service restrictions aligned with the canonical noble hierarchy.
alter table public.world_npcs
  drop constraint if exists world_npcs_rank_requirement_check;
update public.world_npcs set rank_requirement='Marquis'
where rank_requirement='Marquise';
alter table public.world_npcs
  add constraint world_npcs_rank_requirement_check
  check (rank_requirement is null or rank_requirement in
    ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor'));

create table if not exists public.castle_rank_capacity (
  rank_code text not null check (rank_code in ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor')),
  title_gender text not null check (title_gender in ('male','female','neutral')),
  capacity integer,
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (rank_code,title_gender),
  check (capacity is null or capacity >= 0)
);

insert into public.castle_rank_capacity(rank_code,title_gender,capacity) values
 ('Commoner','male',null),('Commoner','female',null),('Commoner','neutral',null),
 ('Baron','male',5000),('Baron','female',5000),('Baron','neutral',5000),
 ('Viscount','male',2500),('Viscount','female',2500),('Viscount','neutral',2500),
 ('Count','male',1000),('Count','female',1000),('Count','neutral',1000),
 ('Marquis','male',500),('Marquis','female',500),('Marquis','neutral',500),
 ('Duke','male',250),('Duke','female',250),('Duke','neutral',250),
 ('King','male',100),('King','female',100),('King','neutral',100),
 ('Emperor','male',1),('Emperor','female',1),('Emperor','neutral',0)
on conflict (rank_code,title_gender) do nothing;

create table if not exists public.castle_titles (
  title_code text primary key,
  rank_code text not null check (rank_code in ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor')),
  title_gender text not null check (title_gender in ('male','female','neutral')),
  display_title text not null unique,
  enabled boolean not null default true
);

insert into public.castle_titles(title_code,rank_code,title_gender,display_title) values
 ('commoner','Commoner','neutral','Commoner'),
 ('baron','Baron','male','Baron'),('baroness','Baron','female','Baroness'),
 ('viscount','Viscount','male','Viscount'),('viscountess','Viscount','female','Viscountess'),
 ('count','Count','male','Count'),('countess','Count','female','Countess'),
 ('marquis','Marquis','male','Marquis'),('marchioness','Marquis','female','Marchioness'),
 ('duke','Duke','male','Duke'),('duchess','Duke','female','Duchess'),
 ('king','King','male','King'),('queen','King','female','Queen'),
 ('emperor','Emperor','male','Emperor'),('empress','Emperor','female','Empress')
on conflict (title_code) do nothing;

create table if not exists public.castle_authority_config (
  id integer primary key default 1 check (id = 1),
  sovereign_member_id uuid references public.members(id) on delete restrict,
  rank_challenge_mode text not null default 'OFF'
    check (rank_challenge_mode in ('OFF','EMPEROR_ONLY','APPROVAL_REQUIRED','AUTOMATIC')),
  updated_at timestamptz not null default now()
);

-- Legacy Emperor ranks are not proof of ownership. Temporarily move all
-- legacy Emperor records to the highest ordinary rank; the configured owner
-- is restored to Emperor only through the authenticated Signet bootstrap.
update public.member_world_profiles
set rank='King',title='King',title_code='king',title_gender='male',floor_number=2
where rank='Emperor';

-- Never infer the sovereign from whichever account happens to hold Emperor.
-- NETHER_EMPEROR_SIGNET must explicitly identify the founder's authenticated Signet.
insert into public.castle_authority_config(id)
values (1) on conflict (id) do nothing;
update public.member_world_profiles set floor_number = case
  when rank='Emperor' then 3 when rank in ('King','Duke','Marquis') then 2 else 1 end;


create table if not exists public.castle_permission_catalog (
  permission_code text primary key,
  description text not null,
  permission_group text not null,
  is_admin_permission boolean not null default false,
  sovereign_only_grant boolean not null default false
);

insert into public.castle_permission_catalog(permission_code,description,permission_group,is_admin_permission,sovereign_only_grant) values
 ('ADMIN_USERS','Manage member accounts and member records','administration',true,true),
 ('ADMIN_GALLERY','Manage gallery corridors and collections','administration',true,true),
 ('ADMIN_ORACLE','Manage Oracle configuration and records','administration',true,true),
 ('ADMIN_COMMUNITY','Manage community content and moderation queues','administration',true,true),
 ('ADMIN_CHAMBERS','Manage chamber configuration and access','administration',true,true),
 ('ADMIN_BROADCAST','Create and manage realm broadcasts','administration',true,true),
 ('ADMIN_STATISTICS','View realm statistics and reports','administration',true,true),
 ('ADMIN_MODERATION','Flag, suspend and moderate members','administration',true,true),
 ('ADMIN_SYSTEM','Manage system configuration','administration',true,true),
 ('chamber.imperial','Enter the Imperial Sanctum','chambers',true,true),
 ('chamber.special','Enter designated restricted chambers','chambers',false,true),
 ('gallery.hall_of_fame','Access restricted Hall of Fame materials','gallery',false,true),
 ('community.council','Participate in council functions','community',false,true),
 ('oracle.deep_archive','Access deep Oracle archive material','oracle',false,false),
 ('oracle.memory_vault','Access the Oracle memory vault','oracle',false,false),
 ('oracle.vision_chamber','Use the Oracle vision chamber','oracle',false,false),
 ('oracle.creation_chamber','Use the Oracle creation chamber','oracle',false,false),
 ('contact.priority','Receive priority correspondence handling','contact',false,false),
 ('contact.high_priority','Receive high-priority correspondence handling','contact',false,false),
 ('contact.royal_correspondence','Use royal correspondence channels','contact',false,false),
 ('contact.direct_royal_channel','Use the direct royal channel','contact',false,false),
 ('gallery.special_download','Download restricted gallery materials','gallery',false,false),
 ('gallery.bind_relic','Bind gallery relics to the Grimoire','gallery',false,false),
 ('archive.forbidden','Access forbidden archive materials','archive',false,true)
on conflict (permission_code) do update set
 description=excluded.description,permission_group=excluded.permission_group,
 is_admin_permission=excluded.is_admin_permission,
 sovereign_only_grant=excluded.sovereign_only_grant;

alter table public.member_permissions
  add column if not exists granted_by_member_id uuid references public.members(id) on delete set null,
  add column if not exists revoked_at timestamptz,
  add column if not exists expires_at timestamptz;

create index if not exists member_permissions_active_idx
  on public.member_permissions(member_id,permission)
  where granted=true and revoked_at is null;

-- ---------------------------------------------------------------------------
-- Chambers: ownership, theme tier, visibility and access are independent.
-- ---------------------------------------------------------------------------
create table if not exists public.castle_chambers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.members(id) on delete cascade,
  chamber_key text not null unique,
  display_name text not null,
  floor_number smallint not null default 0 check (floor_number between 0 and 3),
  theme_tier text not null default 'common'
    check (theme_tier in ('common','baron','viscount','count','marquis','duke','royal','imperial')),
  visibility_state text not null default 'DISCOVERABLE_LOCKED'
    check (visibility_state in ('PUBLIC','DISCOVERABLE_LOCKED')),
  rank_requirement text
    check (rank_requirement is null or rank_requirement in ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor')),
  access_policy text not null default 'OWNER_AND_INVITED'
    check (access_policy in ('OWNER_ONLY','OWNER_AND_INVITED','RANK_AND_INVITED','PUBLIC_READ_ONLY')),
  invitation_policy text not null default 'OWNER'
    check (invitation_policy in ('OWNER','OWNER_OR_ADMIN','SOVEREIGN')),
  customization jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('active','archived','locked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists castle_chambers_owner_idx on public.castle_chambers(owner_id);
create index if not exists castle_chambers_floor_idx on public.castle_chambers(floor_number,status);

create table if not exists public.castle_chamber_access (
  chamber_id uuid not null references public.castle_chambers(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  access_level text not null default 'VISITOR' check (access_level in ('VISITOR','EDITOR','STEWARD')),
  granted_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key(chamber_id,member_id)
);

create table if not exists public.castle_chamber_invitations (
  id uuid primary key default gen_random_uuid(),
  chamber_id uuid not null references public.castle_chambers(id) on delete cascade,
  invited_member_id uuid not null references public.members(id) on delete cascade,
  invited_by uuid not null references public.members(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending','accepted','declined','revoked','expired')),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique(chamber_id,invited_member_id)
);

create table if not exists public.castle_chamber_themes (
  theme_code text primary key,
  minimum_rank text not null check (minimum_rank in ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor')),
  theme_tier text not null,
  configuration jsonb not null default '{}'::jsonb,
  enabled boolean not null default true
);
insert into public.castle_chamber_themes(theme_code,minimum_rank,theme_tier) values
 ('medieval_common','Commoner','common'),('baronial','Baron','baron'),
 ('viscountial','Viscount','viscount'),('comital','Count','count'),
 ('marquisate','Marquis','marquis'),('ducal','Duke','duke'),
 ('royal','King','royal'),('imperial','Emperor','imperial')
on conflict(theme_code) do nothing;

-- ---------------------------------------------------------------------------
-- Permanent event, decree, notification and audit records.
-- ---------------------------------------------------------------------------
create table if not exists public.imperial_decrees (
  id uuid primary key default gen_random_uuid(),
  decree_number bigint generated always as identity unique,
  actor_id uuid references public.members(id) on delete set null,
  target_id uuid references public.members(id) on delete set null,
  action text not null,
  previous_values jsonb not null default '{}'::jsonb,
  new_values jsonb not null default '{}'::jsonb,
  reason text,
  realm_event_id bigint,
  created_at timestamptz not null default now()
);
create index if not exists imperial_decrees_created_idx on public.imperial_decrees(created_at desc);

create table if not exists public.castle_realm_events (
  id bigint generated always as identity primary key,
  event_type text not null,
  severity text not null default 'MINOR' check (severity in ('MINOR','MODERATE','MAJOR','IMPERIAL')),
  actor_id uuid references public.members(id) on delete set null,
  target_id uuid references public.members(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  decree_id uuid references public.imperial_decrees(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists castle_realm_events_created_idx on public.castle_realm_events(created_at desc);
create index if not exists castle_realm_events_type_idx on public.castle_realm_events(event_type,created_at desc);

alter table public.imperial_decrees
  drop constraint if exists imperial_decrees_realm_event_id_fkey;
alter table public.imperial_decrees
  add constraint imperial_decrees_realm_event_id_fkey
  foreign key(realm_event_id) references public.castle_realm_events(id) on delete set null;

create table if not exists public.castle_notifications (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.members(id) on delete cascade,
  event_id bigint references public.castle_realm_events(id) on delete set null,
  notification_type text not null,
  title text not null,
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists castle_notifications_member_idx
  on public.castle_notifications(member_id,created_at desc);

create table if not exists public.castle_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.members(id) on delete set null,
  target_id uuid references public.members(id) on delete set null,
  action text not null,
  previous_values jsonb not null default '{}'::jsonb,
  new_values jsonb not null default '{}'::jsonb,
  reason text,
  source text not null default 'api',
  decree_id uuid references public.imperial_decrees(id) on delete set null,
  event_id bigint references public.castle_realm_events(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists castle_audit_actor_idx on public.castle_audit_log(actor_id,created_at desc);
create index if not exists castle_audit_target_idx on public.castle_audit_log(target_id,created_at desc);

create table if not exists public.castle_family_links (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  related_member_id uuid not null references public.members(id) on delete cascade,
  relationship text not null,
  status text not null default 'pending' check (status in ('pending','accepted','declined','ended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(member_id <> related_member_id),
  unique(member_id,related_member_id,relationship)
);

create table if not exists public.castle_rank_challenges (
  id uuid primary key default gen_random_uuid(),
  challenger_id uuid not null references public.members(id) on delete cascade,
  target_rank text not null check (target_rank in ('Baron','Viscount','Count','Marquis','Duke','King')),
  status text not null default 'pending' check (status in ('pending','approved','rejected','completed','cancelled')),
  reason text,
  reviewed_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- Existing chambers remain member-owned and are represented without exposing
-- their private contents. Users can later customize only within their theme tier.
insert into public.castle_chambers(owner_id,chamber_key,display_name,floor_number,theme_tier,visibility_state,rank_requirement,access_policy)
select p.member_id,'member:'||p.member_id::text,
       coalesce(nullif(p.chamber,''),'Chamber of Souls'),
       case when p.rank='Emperor' then 3 when p.rank in ('King','Duke','Marquis') then 2 else 1 end,
       case p.rank when 'Emperor' then 'imperial' when 'King' then 'royal'
         when 'Duke' then 'duke' when 'Marquis' then 'marquis'
         when 'Count' then 'count' when 'Viscount' then 'viscount'
         when 'Baron' then 'baron' else 'common' end,
       'DISCOVERABLE_LOCKED',p.rank,'OWNER_AND_INVITED'
from public.member_world_profiles p
on conflict(chamber_key) do nothing;

-- ---------------------------------------------------------------------------
-- Shared server-side authorization primitives.
-- ---------------------------------------------------------------------------
create or replace function public.castle_is_sovereign(p_member_id uuid)
returns boolean
language sql stable security definer set search_path=public
as $$
  select exists(
    select 1
    from public.castle_authority_config c
    join public.members m on m.id=c.sovereign_member_id
    where c.id=1 and c.sovereign_member_id=p_member_id
      and m.status='active' and m.is_banned=false
  );
$$;

create or replace function public.castle_has_permission(p_member_id uuid,p_permission text)
returns boolean
language sql stable security definer set search_path=public
as $$
  select exists(
    select 1 from public.members m
    where m.id=p_member_id and m.status='active' and m.is_banned=false
  ) and (
    public.castle_is_sovereign(p_member_id)
    or exists(select 1 from public.member_permissions mp
      where mp.member_id=p_member_id and mp.permission=p_permission
        and mp.granted=true and mp.revoked_at is null
        and (mp.expires_at is null or mp.expires_at>now()))
  );
$$;

create or replace function public.castle_rank_level(p_rank text)
returns integer language sql immutable
as $$
  select case p_rank when 'Commoner' then 0 when 'Baron' then 1
    when 'Viscount' then 2 when 'Count' then 3 when 'Marquis' then 4
    when 'Duke' then 5 when 'King' then 6 when 'Emperor' then 7 else -1 end;
$$;

-- Only the configured sovereign can grant/remove permissions and ranks.
create or replace function public.castle_set_member_permissions(
  p_actor_id uuid,p_target_id uuid,p_permissions text[],p_reason text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  target public.members;
  old_values jsonb;
  new_values jsonb;
  permission_item text;
  event_id bigint;
  decree_id uuid;
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Sovereign authority required'; end if;
  if p_actor_id=p_target_id then raise exception 'Sovereign permissions are inherent and cannot be delegated to self'; end if;
  select * into target from public.members where id=p_target_id for update;
  if not found then raise exception 'Member not found'; end if;
  if p_permissions is null then p_permissions:=array[]::text[]; end if;
  if exists(select 1 from unnest(p_permissions) x
    left join public.castle_permission_catalog c on c.permission_code=x
    where c.permission_code is null) then raise exception 'Unknown permission'; end if;

  select coalesce(jsonb_agg(permission order by permission),'[]'::jsonb)
    into old_values from public.member_permissions
    where member_id=p_target_id and granted=true and revoked_at is null;

  delete from public.member_permissions where member_id=p_target_id
    and permission in (select permission_code from public.castle_permission_catalog);
  insert into public.member_permissions(member_id,permission,granted,metadata,granted_by,granted_by_member_id,updated_at)
  select p_target_id,x,true,jsonb_build_object('reason',left(coalesce(p_reason,''),500)),
    'The Emperor',p_actor_id,now()
  from (select distinct unnest(p_permissions) x) q;

  select coalesce(jsonb_agg(permission order by permission),'[]'::jsonb)
    into new_values from public.member_permissions
    where member_id=p_target_id and granted=true and revoked_at is null;

  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('permissions_changed','MAJOR',p_actor_id,p_target_id,
      jsonb_build_object('previous',old_values,'new',new_values)) returning id into event_id;
  insert into public.imperial_decrees(actor_id,target_id,action,previous_values,new_values,reason,realm_event_id)
    values(p_actor_id,p_target_id,'PERMISSIONS_CHANGED',jsonb_build_object('permissions',old_values),
      jsonb_build_object('permissions',new_values),left(coalesce(p_reason,''),1000),event_id)
    returning id into decree_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,reason,source,decree_id,event_id)
    values(p_actor_id,p_target_id,'PERMISSIONS_CHANGED',jsonb_build_object('permissions',old_values),
      jsonb_build_object('permissions',new_values),left(coalesce(p_reason,''),1000),'api',decree_id,event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_target_id,event_id,'permissions','Castle permissions updated','The Emperor has changed your castle permissions.');
  return jsonb_build_object('memberId',p_target_id,'permissions',new_values,'eventId',event_id,'decreeId',decree_id);
end;
$$;

create or replace function public.castle_assign_rank(
  p_actor_id uuid,p_target_id uuid,p_rank text,p_title_code text,p_reason text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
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
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Only the Emperor may grant noble rank or title'; end if;
  if p_rank not in ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor') then raise exception 'Invalid rank'; end if;
  select * into target from public.members where id=p_target_id for update;
  if not found then raise exception 'Member not found'; end if;
  if target.status<>'active' or target.is_banned then raise exception 'Inactive or banned members cannot receive a rank'; end if;
  if public.castle_is_sovereign(p_target_id) and (p_rank<>'Emperor' or p_title_code<>'emperor') then raise exception 'The sovereign cannot be demoted or retitled as Empress'; end if;
  if not public.castle_is_sovereign(p_target_id) and p_rank='Emperor' and p_title_code<>'empress' then raise exception 'Only the configured sovereign may hold the Emperor title'; end if;
  if not public.castle_is_sovereign(p_target_id) and p_rank<>'Emperor' and p_title_code='empress' then raise exception 'Empress title must use the Emperor tier'; end if;

  select * into profile from public.member_world_profiles where member_id=p_target_id for update;
  if not found then raise exception 'Member profile not found'; end if;
  select * into title_row from public.castle_titles where title_code=p_title_code and rank_code=p_rank and enabled=true;
  if not found then raise exception 'Title does not match the selected rank'; end if;

  -- Serialize assignments for the same rank/title-gender so concurrent
  -- grants cannot exceed the configured capacity.
  select capacity into cap from public.castle_rank_capacity
    where rank_code=p_rank and title_gender=title_row.title_gender and enabled=true
    for update;
  if not found then raise exception 'Rank capacity is disabled'; end if;
  if cap is not null then
    select count(*) into current_count from public.member_world_profiles
      where rank=p_rank and title_gender=title_row.title_gender and member_id<>p_target_id;
    if current_count>=cap then raise exception 'Rank capacity has been reached'; end if;
  end if;

  target_floor:=case p_rank when 'Emperor' then 3 when 'King' then 2 when 'Duke' then 2
    when 'Marquis' then 2 when 'Count' then 1 when 'Viscount' then 1
    when 'Baron' then 1 else 1 end;
  previous:=jsonb_build_object('rank',profile.rank,'title',profile.title,'titleCode',profile.title_code,'gender',profile.title_gender,'floor',profile.floor_number);
  update public.member_world_profiles set rank=p_rank,title=title_row.display_title,
    title_code=p_title_code,title_gender=title_row.title_gender,floor_number=target_floor,updated_at=now()
    where member_id=p_target_id;
  update public.castle_chambers set floor_number=target_floor,
    theme_tier=case p_rank when 'Emperor' then 'imperial' when 'King' then 'royal'
      when 'Duke' then 'duke' when 'Marquis' then 'marquis' when 'Count' then 'count'
      when 'Viscount' then 'viscount' when 'Baron' then 'baron' else 'common' end,
    rank_requirement=p_rank,updated_at=now()
    where owner_id=p_target_id and chamber_key='member:'||p_target_id::text;
  next_values:=jsonb_build_object('rank',p_rank,'title',title_row.display_title,'titleCode',p_title_code,'gender',title_row.title_gender,'floor',target_floor);

  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('rank_title_granted',case when p_rank in ('King','Emperor') then 'IMPERIAL' else 'MAJOR' end,
      p_actor_id,p_target_id,jsonb_build_object('previous',previous,'new',next_values)) returning id into event_id;
  insert into public.imperial_decrees(actor_id,target_id,action,previous_values,new_values,reason,realm_event_id)
    values(p_actor_id,p_target_id,'RANK_TITLE_GRANTED',previous,next_values,left(coalesce(p_reason,''),1000),event_id)
    returning id into decree_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,reason,source,decree_id,event_id)
    values(p_actor_id,p_target_id,'RANK_TITLE_GRANTED',previous,next_values,left(coalesce(p_reason,''),1000),'api',decree_id,event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_target_id,event_id,'rank','A noble decree has been issued',
      'You are now '||title_row.display_title||'. Your assigned castle floor has been updated.');
  return jsonb_build_object('memberId',p_target_id,'rank',p_rank,'title',title_row.display_title,
    'floor',target_floor,'eventId',event_id,'decreeId',decree_id);
end;
$$;

create or replace function public.castle_can_access_chamber(p_member_id uuid,p_chamber_id uuid)
returns boolean language plpgsql stable security definer set search_path=public as $$
declare
  chamber public.castle_chambers;
  profile public.member_world_profiles;
begin
  -- A chamber owner or invitee loses all access while their Signet is inactive
  -- or banned. Ownership must never bypass member status.
  if not exists(select 1 from public.members
      where id=p_member_id and status='active' and is_banned=false) then
    return false;
  end if;
  select * into chamber from public.castle_chambers where id=p_chamber_id and status='active';
  if not found then return false; end if;
  if chamber.owner_id=p_member_id or public.castle_is_sovereign(p_member_id) then return true; end if;
  select * into profile from public.member_world_profiles where member_id=p_member_id;
  if not found then return false; end if;
  if chamber.rank_requirement is not null
     and public.castle_rank_level(profile.rank)<public.castle_rank_level(chamber.rank_requirement) then return false; end if;
  if chamber.visibility_state='PUBLIC' and chamber.access_policy in ('PUBLIC_READ_ONLY','RANK_AND_INVITED') then return true; end if;
  if exists(select 1 from public.castle_chamber_access a where a.chamber_id=p_chamber_id and a.member_id=p_member_id) then return true; end if;
  if exists(select 1 from public.castle_chamber_invitations i where i.chamber_id=p_chamber_id
      and i.invited_member_id=p_member_id and i.status='accepted'
      and (i.expires_at is null or i.expires_at>now())) then return true; end if;
  return false;
end;
$$;

create or replace function public.castle_set_chamber_visibility(
  p_actor_id uuid,p_chamber_id uuid,p_visibility text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  chamber public.castle_chambers;
  event_id bigint;
begin
  if not exists(select 1 from public.members where id=p_actor_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  if p_visibility not in ('PUBLIC','DISCOVERABLE_LOCKED') then raise exception 'Invalid visibility state'; end if;
  select * into chamber from public.castle_chambers where id=p_chamber_id for update;
  if not found then raise exception 'Chamber not found'; end if;
  if chamber.owner_id<>p_actor_id and not public.castle_has_permission(p_actor_id,'ADMIN_CHAMBERS') then
    raise exception 'Chamber ownership or ADMIN_CHAMBERS permission required';
  end if;
  update public.castle_chambers set visibility_state=p_visibility,updated_at=now() where id=p_chamber_id;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('chamber_visibility_changed','MODERATE',p_actor_id,chamber.owner_id,
      jsonb_build_object('chamberId',p_chamber_id,'from',chamber.visibility_state,'to',p_visibility))
    returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,event_id)
    values(p_actor_id,chamber.owner_id,'CHAMBER_VISIBILITY_CHANGED',
      jsonb_build_object('visibility',chamber.visibility_state),jsonb_build_object('visibility',p_visibility),event_id);
  return jsonb_build_object('chamberId',p_chamber_id,'visibility',p_visibility,'eventId',event_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Protect all new tables. Service role only; browser clients never write these.
-- ---------------------------------------------------------------------------
alter table public.castle_rank_capacity enable row level security;
alter table public.castle_titles enable row level security;
alter table public.castle_authority_config enable row level security;
alter table public.castle_permission_catalog enable row level security;
alter table public.castle_chambers enable row level security;
alter table public.castle_chamber_access enable row level security;
alter table public.castle_chamber_invitations enable row level security;
alter table public.castle_chamber_themes enable row level security;
alter table public.imperial_decrees enable row level security;
alter table public.castle_realm_events enable row level security;
alter table public.castle_notifications enable row level security;
alter table public.castle_audit_log enable row level security;
alter table public.castle_family_links enable row level security;
alter table public.castle_rank_challenges enable row level security;

revoke all on public.castle_rank_capacity,public.castle_titles,public.castle_authority_config,
 public.castle_permission_catalog,public.castle_chambers,public.castle_chamber_access,
 public.castle_chamber_invitations,public.castle_chamber_themes,public.imperial_decrees,
 public.castle_realm_events,public.castle_notifications,public.castle_audit_log,
 public.castle_family_links,public.castle_rank_challenges from anon,authenticated;

grant select on public.castle_rank_capacity,public.castle_titles,public.castle_permission_catalog,
 public.castle_chamber_themes to service_role;
grant all on public.castle_rank_capacity,public.castle_titles,public.castle_authority_config,
 public.castle_permission_catalog,public.castle_chambers,public.castle_chamber_access,
 public.castle_chamber_invitations,public.castle_chamber_themes,public.imperial_decrees,
 public.castle_realm_events,public.castle_notifications,public.castle_audit_log,
 public.castle_family_links,public.castle_rank_challenges to service_role;

revoke all on function public.castle_is_sovereign(uuid) from public,anon,authenticated;
revoke all on function public.castle_has_permission(uuid,text) from public,anon,authenticated;
revoke all on function public.castle_rank_level(text) from public,anon,authenticated;
revoke all on function public.castle_set_member_permissions(uuid,uuid,text[],text) from public,anon,authenticated;
revoke all on function public.castle_assign_rank(uuid,uuid,text,text,text) from public,anon,authenticated;
revoke all on function public.castle_can_access_chamber(uuid,uuid) from public,anon,authenticated;
revoke all on function public.castle_set_chamber_visibility(uuid,uuid,text) from public,anon,authenticated;

grant execute on function public.castle_is_sovereign(uuid) to service_role;
grant execute on function public.castle_has_permission(uuid,text) to service_role;
grant execute on function public.castle_rank_level(text) to service_role;
grant execute on function public.castle_set_member_permissions(uuid,uuid,text[],text) to service_role;
grant execute on function public.castle_assign_rank(uuid,uuid,text,text,text) to service_role;
grant execute on function public.castle_can_access_chamber(uuid,uuid) to service_role;
grant execute on function public.castle_set_chamber_visibility(uuid,uuid,text) to service_role;

commit;

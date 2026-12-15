-- NETHERWORLD CASTLE — authority runtime procedures
-- Run after 20261122_castle_authority_system.sql.
-- Adds executable chamber assignment, rank capacity and rank-challenge workflows.

begin;

-- Retain supported non-administrative privileges from the earlier Oracle and Gallery systems.
insert into public.castle_permission_catalog(permission_code,description,permission_group,is_admin_permission,sovereign_only_grant) values
 ('oracle.deep_archive','Access the Oracle deep archive','oracle',false,true),
 ('oracle.memory_vault','Access Oracle memory vault','oracle',false,true),
 ('oracle.vision_chamber','Access Oracle vision chamber','oracle',false,true),
 ('oracle.creation_chamber','Use Oracle creation chamber','oracle',false,true),
 ('contact.priority','Priority correspondence handling','community',false,true),
 ('contact.high_priority','High-priority correspondence handling','community',false,true),
 ('contact.royal_correspondence','Royal correspondence channel','community',false,true),
 ('contact.direct_royal_channel','Direct royal correspondence channel','community',false,true),
 ('gallery.special_download','Download restricted gallery items','gallery',false,true),
 ('gallery.bind_relic','Bind approved gallery relics','gallery',false,true),
 ('archive.forbidden','Access restricted archive records','gallery',false,true)
on conflict(permission_code) do nothing;

create or replace function public.castle_set_member_permissions(
  p_actor_id uuid,p_target_id uuid,p_permissions text[],p_reason text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  old_values jsonb;
  new_values jsonb;
  event_id bigint;
  decree_id uuid;
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Sovereign authority required'; end if;
  if p_actor_id=p_target_id then raise exception 'Sovereign permissions are inherent and cannot be delegated to self'; end if;
  if not exists(select 1 from public.members where id=p_target_id) then raise exception 'Member not found'; end if;
  if not exists(select 1 from public.members where id=p_target_id and status='active' and is_banned=false) then
    raise exception 'Inactive or banned members cannot receive castle permissions';
  end if;
  p_permissions:=coalesce(p_permissions,array[]::text[]);
  if exists(select 1 from unnest(p_permissions) requested(permission)
    left join public.castle_permission_catalog catalog
      on catalog.permission_code=requested.permission
    where catalog.permission_code is null) then raise exception 'Unknown permission'; end if;

  select coalesce(jsonb_agg(permission order by permission),'[]'::jsonb)
    into old_values from public.member_permissions
    where member_id=p_target_id and granted=true and revoked_at is null
      and (expires_at is null or expires_at>now());

  -- Revoke only castle-catalogued permissions and preserve unrelated legacy grants.
  update public.member_permissions
    set granted=false,revoked_at=now(),updated_at=now(),
        metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('revokedReason',left(coalesce(p_reason,''),500))
    where member_id=p_target_id
      and permission in (select permission_code from public.castle_permission_catalog)
      and granted=true and revoked_at is null;

  insert into public.member_permissions(
    member_id,permission,granted,metadata,granted_by,granted_by_member_id,revoked_at,expires_at,updated_at
  )
  select p_target_id,permission,true,jsonb_build_object('reason',left(coalesce(p_reason,''),500)),
    'The Emperor',p_actor_id,null,null,now()
  from (select distinct unnest(p_permissions) permission) selected
  on conflict(member_id,permission) do update set
    granted=true,metadata=excluded.metadata,granted_by=excluded.granted_by,
    granted_by_member_id=excluded.granted_by_member_id,
    revoked_at=null,expires_at=null,updated_at=now();

  select coalesce(jsonb_agg(permission order by permission),'[]'::jsonb)
    into new_values from public.member_permissions
    where member_id=p_target_id and granted=true and revoked_at is null
      and (expires_at is null or expires_at>now());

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

create table if not exists public.castle_oracle_settings (
  id integer primary key default 1 check(id=1),
  enabled boolean not null default true,
  voice_enabled boolean not null default true,
  max_history integer not null default 12 check(max_history between 4 and 30),
  memory_limit integer not null default 20 check(memory_limit between 4 and 40),
  maintenance_message text not null default 'The Oracle is temporarily veiled.',
  updated_by uuid references public.members(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.castle_oracle_settings(id) values(1) on conflict(id) do nothing;

-- Bring legacy NPC rank constraints into line with the canonical hierarchy.
alter table public.world_npcs drop constraint if exists world_npcs_rank_requirement_check;
update public.world_npcs set rank_requirement='Marquis' where rank_requirement='Marquise';
alter table public.world_npcs add constraint world_npcs_rank_requirement_check
  check (rank_requirement is null or rank_requirement in
    ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor'));

update public.member_world_profiles
set title_gender='female',
    title_code=case lower(coalesce(title,''))
      when 'baroness' then 'baroness'
      when 'viscountess' then 'viscountess'
      when 'countess' then 'countess'
      when 'marquise' then 'marchioness'
      when 'marchioness' then 'marchioness'
      when 'duchess' then 'duchess'
      when 'queen' then 'queen'
      when 'empress' then 'empress'
      else title_code end
where lower(coalesce(title,'')) in ('baroness','viscountess','countess','marquise','marchioness','duchess','queen','empress');

update public.member_world_profiles
set title_code=case rank
  when 'Commoner' then 'commoner' when 'Baron' then 'baron'
  when 'Viscount' then 'viscount' when 'Count' then 'count'
  when 'Marquis' then 'marquis' when 'Duke' then 'duke'
  when 'King' then 'king' when 'Emperor' then 'emperor' end
where title_code is null and title_gender<>'female';

update public.member_world_profiles set floor_number=case
  when rank='Emperor' then 3 when rank in ('King','Duke','Marquis') then 2 else 1 end;

-- The Empress is a ceremonial sovereign-tier title, not the configured owner.
-- Only castle_is_sovereign() grants the Emperor's ultimate authority.
update public.castle_rank_capacity set capacity=1
where rank_code='Emperor' and title_gender='female';

create or replace function public.castle_update_own_chamber(
  p_member_id uuid,p_chamber_name text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  member_row public.members;
  profile public.member_world_profiles;
  clean_name text:=nullif(trim(coalesce(p_chamber_name,'')),'');
  floor_value smallint;
  tier_value text;
  event_id bigint;
  previous_name text;
begin
  if clean_name is null or char_length(clean_name)>60 then raise exception 'Chamber name must contain 1 to 60 characters'; end if;
  select * into member_row from public.members where id=p_member_id for update;
  if not found or member_row.status<>'active' or member_row.is_banned then raise exception 'Active Signet required'; end if;
  if clean_name='Emperor''s Sanctum' and not public.castle_is_sovereign(p_member_id) then
    raise exception 'The Emperor''s Sanctum is reserved for the configured sovereign';
  end if;
  select * into profile from public.member_world_profiles where member_id=p_member_id for update;
  if not found then raise exception 'Member profile not found'; end if;
  previous_name:=profile.chamber;
  floor_value:=case profile.rank when 'Emperor' then 3 when 'King' then 2 when 'Duke' then 2
    when 'Marquis' then 2 else 1 end;
  tier_value:=case profile.rank when 'Emperor' then 'imperial' when 'King' then 'royal'
    when 'Duke' then 'duke' when 'Marquis' then 'marquis' when 'Count' then 'count'
    when 'Viscount' then 'viscount' when 'Baron' then 'baron' else 'common' end;
  update public.member_world_profiles set chamber=clean_name,floor_number=floor_value,updated_at=now()
    where member_id=p_member_id;
  insert into public.castle_chambers(owner_id,chamber_key,display_name,floor_number,theme_tier,
    visibility_state,rank_requirement,access_policy)
  values(p_member_id,'member:'||p_member_id::text,clean_name,floor_value,tier_value,
    'DISCOVERABLE_LOCKED',profile.rank,'OWNER_AND_INVITED')
  on conflict(chamber_key) do update set display_name=excluded.display_name,
    floor_number=excluded.floor_number,theme_tier=excluded.theme_tier,
    rank_requirement=excluded.rank_requirement,updated_at=now();
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('personal_chamber_changed','MINOR',p_member_id,p_member_id,
      jsonb_build_object('previous',previous_name,'new',clean_name,'floor',floor_value,'themeTier',tier_value))
    returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,event_id)
    values(p_member_id,p_member_id,'PERSONAL_CHAMBER_CHANGED',
      jsonb_build_object('chamber',previous_name),jsonb_build_object('chamber',clean_name,'floor',floor_value),event_id);
  return jsonb_build_object('chamber',clean_name,'floor',floor_value,'themeTier',tier_value,'eventId',event_id);
end;
$$;

create or replace function public.castle_assign_member_chamber(
  p_actor_id uuid,p_target_id uuid,p_chamber_name text,p_reason text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  target public.members;
  profile public.member_world_profiles;
  chamber public.castle_chambers;
  clean_name text:=nullif(left(trim(coalesce(p_chamber_name,'')),80),'');
  floor_value smallint;
  tier_value text;
  event_id bigint;
  decree_id uuid;
  previous jsonb;
  next_values jsonb;
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Only the Emperor may assign a member chamber'; end if;
  if clean_name is null then raise exception 'Chamber name is required'; end if;
  select * into target from public.members where id=p_target_id for update;
  if not found then raise exception 'Member not found'; end if;
  if target.status<>'active' or target.is_banned then raise exception 'Inactive or banned members cannot receive a chamber'; end if;
  select * into profile from public.member_world_profiles where member_id=p_target_id for update;
  if not found then raise exception 'Member profile not found'; end if;

  floor_value:=case profile.rank when 'Emperor' then 3 when 'King' then 2
    when 'Duke' then 2 when 'Marquis' then 2 else 1 end;
  tier_value:=case profile.rank when 'Emperor' then 'imperial' when 'King' then 'royal'
    when 'Duke' then 'duke' when 'Marquis' then 'marquis' when 'Count' then 'count'
    when 'Viscount' then 'viscount' when 'Baron' then 'baron' else 'common' end;

  previous:=jsonb_build_object('chamber',profile.chamber);
  update public.member_world_profiles set chamber=clean_name,floor_number=floor_value,updated_at=now()
    where member_id=p_target_id;
  insert into public.castle_chambers(owner_id,chamber_key,display_name,floor_number,theme_tier,
    visibility_state,rank_requirement,access_policy)
  values(p_target_id,'member:'||p_target_id::text,clean_name,floor_value,tier_value,
    'DISCOVERABLE_LOCKED',profile.rank,'OWNER_AND_INVITED')
  on conflict(chamber_key) do update set display_name=excluded.display_name,
    floor_number=excluded.floor_number,theme_tier=excluded.theme_tier,
    rank_requirement=excluded.rank_requirement,updated_at=now()
  returning * into chamber;

  next_values:=jsonb_build_object('chamber',clean_name,'floor',floor_value,'themeTier',tier_value);
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('member_chamber_assigned','MAJOR',p_actor_id,p_target_id,
      jsonb_build_object('previous',previous,'new',next_values)) returning id into event_id;
  insert into public.imperial_decrees(actor_id,target_id,action,previous_values,new_values,reason,realm_event_id)
    values(p_actor_id,p_target_id,'CHAMBER_ASSIGNED',previous,next_values,left(coalesce(p_reason,''),1000),event_id)
    returning id into decree_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,reason,source,decree_id,event_id)
    values(p_actor_id,p_target_id,'CHAMBER_ASSIGNED',previous,next_values,left(coalesce(p_reason,''),1000),'api',decree_id,event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_target_id,event_id,'chamber','Your chamber has been assigned',
      'The Emperor has assigned your chamber to '||clean_name||'.');
  return jsonb_build_object('memberId',p_target_id,'chamberId',chamber.id,'chamber',clean_name,
    'floor',floor_value,'themeTier',tier_value,'eventId',event_id,'decreeId',decree_id);
end;
$$;

create or replace function public.castle_invite_to_chamber(
  p_actor_id uuid,p_chamber_id uuid,p_invited_member_id uuid,p_expires_at timestamptz default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  chamber public.castle_chambers;
  invitation_id uuid;
  event_id bigint;
begin
  if not exists(select 1 from public.members where id=p_actor_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  select * into chamber from public.castle_chambers where id=p_chamber_id and status='active' for update;
  if not found then raise exception 'Chamber not found'; end if;
  if p_invited_member_id=p_actor_id then raise exception 'A member cannot invite their own Signet'; end if;
  if p_expires_at is null then p_expires_at:=now()+interval '30 days'; end if;
  if p_expires_at<=now() or p_expires_at>now()+interval '90 days' then
    raise exception 'Chamber invitations must expire within the next 90 days';
  end if;
  if chamber.invitation_policy='SOVEREIGN' and not public.castle_is_sovereign(p_actor_id) then
    raise exception 'Only the Emperor may invite members to this chamber';
  elsif chamber.invitation_policy='OWNER' and chamber.owner_id<>p_actor_id then
    raise exception 'Only the chamber owner may invite members';
  elsif chamber.invitation_policy='OWNER_OR_ADMIN'
    and chamber.owner_id<>p_actor_id and not public.castle_has_permission(p_actor_id,'ADMIN_CHAMBERS') then
    raise exception 'Chamber ownership or ADMIN_CHAMBERS permission required';
  end if;
  if not exists(select 1 from public.members where id=p_invited_member_id and status='active' and is_banned=false) then
    raise exception 'Invited member is not active';
  end if;
  insert into public.castle_chamber_invitations(chamber_id,invited_member_id,invited_by,status,expires_at)
    values(p_chamber_id,p_invited_member_id,p_actor_id,'pending',p_expires_at)
  on conflict(chamber_id,invited_member_id) do update set invited_by=excluded.invited_by,
    status='pending',expires_at=excluded.expires_at,responded_at=null,created_at=now()
  returning id into invitation_id;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('chamber_invitation_sent','MINOR',p_actor_id,p_invited_member_id,
      jsonb_build_object('chamberId',p_chamber_id,'invitationId',invitation_id)) returning id into event_id;
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_invited_member_id,event_id,'chamber_invitation','A chamber invitation awaits',
      'You have been invited to enter '||chamber.display_name||'.');
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_actor_id,p_invited_member_id,'CHAMBER_INVITATION_SENT',
      jsonb_build_object('chamberId',p_chamber_id,'invitationId',invitation_id),event_id);
  return jsonb_build_object('invitationId',invitation_id,'chamberId',p_chamber_id,'status','pending');
end;
$$;

create or replace function public.castle_respond_chamber_invitation(
  p_member_id uuid,p_invitation_id uuid,p_accept boolean
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  invitation public.castle_chamber_invitations;
  chamber public.castle_chambers;
  event_id bigint;
  next_status text;
begin
  if not exists(select 1 from public.members where id=p_member_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  select * into invitation from public.castle_chamber_invitations
    where id=p_invitation_id and invited_member_id=p_member_id for update;
  if not found then raise exception 'Chamber invitation not found'; end if;
  if invitation.status<>'pending' then raise exception 'Chamber invitation is no longer pending'; end if;
  if invitation.expires_at is not null and invitation.expires_at<=now() then
    update public.castle_chamber_invitations set status='expired',responded_at=now() where id=p_invitation_id;
    return jsonb_build_object('invitationId',p_invitation_id,'chamberId',invitation.chamber_id,'status','expired');
  end if;
  select * into chamber from public.castle_chambers where id=invitation.chamber_id and status='active';
  if not found then raise exception 'Chamber is no longer active'; end if;
  next_status:=case when p_accept then 'accepted' else 'declined' end;
  update public.castle_chamber_invitations set status=next_status,responded_at=now() where id=p_invitation_id;
  if p_accept then
    insert into public.castle_chamber_access(chamber_id,member_id,access_level,granted_by)
      values(invitation.chamber_id,p_member_id,'VISITOR',invitation.invited_by)
    on conflict(chamber_id,member_id) do update set access_level='VISITOR',granted_by=excluded.granted_by;
  end if;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('chamber_invitation_'||next_status,'MINOR',p_member_id,p_member_id,
      jsonb_build_object('chamberId',invitation.chamber_id,'invitationId',p_invitation_id)) returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_member_id,p_member_id,'CHAMBER_INVITATION_'||upper(next_status),
      jsonb_build_object('chamberId',invitation.chamber_id,'invitationId',p_invitation_id),event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(invitation.invited_by,event_id,'chamber_invitation_response','A chamber invitation was answered',
      case when p_accept then 'A member accepted your chamber invitation.' else 'A member declined your chamber invitation.' end);
  return jsonb_build_object('invitationId',p_invitation_id,'chamberId',invitation.chamber_id,'status',next_status);
end;
$$;

update public.castle_chamber_themes set configuration=jsonb_build_object(
  'wallMaterial',jsonb_build_array('dark_stone','aged_plaster'),
  'floorMaterial',jsonb_build_array('grey_flagstone','black_oak'),
  'accent',jsonb_build_array('ash','iron'),
  'furnishing',jsonb_build_array('simple_medieval','candlelit'),
  'banner',jsonb_build_array('plain','house_crest'),
  'lighting',jsonb_build_array('candle','torch')
) where theme_tier='common';
update public.castle_chamber_themes set configuration=jsonb_build_object(
  'wallMaterial',jsonb_build_array('dark_stone','ironstone'),
  'floorMaterial',jsonb_build_array('black_marble','dark_oak'),
  'accent',jsonb_build_array('crimson','forged_iron'),
  'furnishing',jsonb_build_array('baronial','candlelit'),
  'banner',jsonb_build_array('house_crest','baronial'),
  'lighting',jsonb_build_array('candle','torch','wall_sconce')
) where theme_tier='baron';
update public.castle_chamber_themes set configuration=jsonb_build_object(
  'wallMaterial',jsonb_build_array('midnight_stone','dark_marble'),
  'floorMaterial',jsonb_build_array('indigo_marble','black_oak'),
  'accent',jsonb_build_array('midnight_indigo','silver'),
  'furnishing',jsonb_build_array('viscountial','velvet'),
  'banner',jsonb_build_array('house_crest','indigo_standard'),
  'lighting',jsonb_build_array('candle','torch','silver_sconce')
) where theme_tier='viscount';
update public.castle_chamber_themes set configuration=jsonb_build_object(
  'wallMaterial',jsonb_build_array('gothic_stone','smoked_marble'),
  'floorMaterial',jsonb_build_array('burnished_oak','dark_marble'),
  'accent',jsonb_build_array('amethyst','bronze'),
  'furnishing',jsonb_build_array('comital','antique'),
  'banner',jsonb_build_array('house_crest','count_standard'),
  'lighting',jsonb_build_array('candle','torch','chandelier')
) where theme_tier='count';
update public.castle_chamber_themes set configuration=jsonb_build_object(
  'wallMaterial',jsonb_build_array('black_marble','velvet_panel'),
  'floorMaterial',jsonb_build_array('ebony','polished_stone'),
  'accent',jsonb_build_array('crimson_velvet','iron'),
  'furnishing',jsonb_build_array('marquisate','ornate'),
  'banner',jsonb_build_array('house_crest','marquis_standard'),
  'lighting',jsonb_build_array('candle','chandelier','dramatic_torch')
) where theme_tier='marquis';
update public.castle_chamber_themes set configuration=jsonb_build_object(
  'wallMaterial',jsonb_build_array('obsidian','dark_marble'),
  'floorMaterial',jsonb_build_array('black_marble','forged_stone'),
  'accent',jsonb_build_array('amber','forged_bronze'),
  'furnishing',jsonb_build_array('ducal','grand'),
  'banner',jsonb_build_array('house_crest','ducal_standard'),
  'lighting',jsonb_build_array('chandelier','torch','dramatic_torch')
) where theme_tier='duke';
update public.castle_chamber_themes set configuration=jsonb_build_object(
  'wallMaterial',jsonb_build_array('royal_obsidian','black_marble'),
  'floorMaterial',jsonb_build_array('royal_marble','ebony'),
  'accent',jsonb_build_array('royal_gold','ivory'),
  'furnishing',jsonb_build_array('royal','ceremonial'),
  'banner',jsonb_build_array('royal_standard','house_crest'),
  'lighting',jsonb_build_array('grand_chandelier','torch','candle')
) where theme_tier='royal';
update public.castle_chamber_themes set configuration=jsonb_build_object(
  'wallMaterial',jsonb_build_array('imperial_obsidian','black_marble'),
  'floorMaterial',jsonb_build_array('imperial_marble','ebony'),
  'accent',jsonb_build_array('imperial_gold','ivory'),
  'furnishing',jsonb_build_array('imperial','ceremonial'),
  'banner',jsonb_build_array('imperial_standard','house_crest'),
  'lighting',jsonb_build_array('grand_chandelier','imperial_torch','candle')
) where theme_tier='imperial';

create or replace function public.castle_update_chamber_customization(
  p_actor_id uuid,p_chamber_id uuid,p_customization jsonb
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  chamber public.castle_chambers;
  options jsonb;
  key_name text;
  value_text text;
  event_id bigint;
  previous jsonb;
begin
  if not exists(select 1 from public.members where id=p_actor_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  select * into chamber from public.castle_chambers where id=p_chamber_id and status='active' for update;
  if not found then raise exception 'Chamber not found'; end if;
  if not public.castle_can_edit_chamber(p_actor_id,p_chamber_id) then
    raise exception 'Chamber ownership, editor access, or ADMIN_CHAMBERS permission required';
  end if;
  if jsonb_typeof(p_customization)<>'object' or octet_length(p_customization::text)>4000 then
    raise exception 'Chamber customization must be a JSON object under 4 KB';
  end if;
  select configuration into options from public.castle_chamber_themes
    where theme_tier=chamber.theme_tier and enabled=true limit 1;
  if options is null then raise exception 'No customization theme is configured for this chamber tier'; end if;
  for key_name,value_text in select key,value#>>'{}' from jsonb_each(p_customization) loop
    if key_name not in ('wallMaterial','floorMaterial','accent','furnishing','banner','lighting') then
      raise exception 'Unsupported chamber customization field';
    end if;
    if not coalesce((options->key_name) ? value_text,false) then
      raise exception 'This customization is not available at the chamber theme tier';
    end if;
  end loop;
  previous:=chamber.customization;
  update public.castle_chambers set customization=p_customization,updated_at=now() where id=p_chamber_id;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('chamber_customized','MINOR',p_actor_id,chamber.owner_id,
      jsonb_build_object('chamberId',p_chamber_id,'previous',previous,'new',p_customization)) returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,event_id)
    values(p_actor_id,chamber.owner_id,'CHAMBER_CUSTOMIZED',
      jsonb_build_object('customization',previous),jsonb_build_object('customization',p_customization),event_id);
  return jsonb_build_object('chamberId',p_chamber_id,'customization',p_customization,'eventId',event_id);
end;
$$;

create or replace function public.castle_set_chamber_access_level(
  p_actor_id uuid,p_chamber_id uuid,p_target_member_id uuid,p_access_level text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  chamber public.castle_chambers;
  event_id bigint;
begin
  if not exists(select 1 from public.members where id=p_actor_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  if p_access_level not in ('VISITOR','EDITOR','STEWARD') then raise exception 'Invalid chamber access level'; end if;
  select * into chamber from public.castle_chambers where id=p_chamber_id and status='active' for update;
  if not found then raise exception 'Chamber not found'; end if;
  if chamber.owner_id<>p_actor_id and not public.castle_has_permission(p_actor_id,'ADMIN_CHAMBERS') then
    raise exception 'Chamber ownership or ADMIN_CHAMBERS permission required';
  end if;
  if not exists(select 1 from public.members where id=p_target_member_id and status='active' and is_banned=false) then
    raise exception 'Target member is not active';
  end if;
  insert into public.castle_chamber_access(chamber_id,member_id,access_level,granted_by)
    values(p_chamber_id,p_target_member_id,p_access_level,p_actor_id)
  on conflict(chamber_id,member_id) do update set access_level=excluded.access_level,granted_by=excluded.granted_by;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('chamber_access_level_changed','MODERATE',p_actor_id,p_target_member_id,
      jsonb_build_object('chamberId',p_chamber_id,'accessLevel',p_access_level)) returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_actor_id,p_target_member_id,'CHAMBER_ACCESS_LEVEL_CHANGED',
      jsonb_build_object('chamberId',p_chamber_id,'accessLevel',p_access_level),event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_target_member_id,event_id,'chamber_access','Your chamber access was updated',
      'Your chamber access level is now '||p_access_level||'.');
  return jsonb_build_object('chamberId',p_chamber_id,'memberId',p_target_member_id,'accessLevel',p_access_level);
end;
$$;

create or replace function public.castle_can_edit_chamber(p_member_id uuid,p_chamber_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.members m
    where m.id=p_member_id and m.status='active' and m.is_banned=false)
    and (
      exists(select 1 from public.castle_chambers c
        where c.id=p_chamber_id and c.status='active' and
          (c.owner_id=p_member_id or public.castle_has_permission(p_member_id,'ADMIN_CHAMBERS')))
      or exists(select 1 from public.castle_chamber_access a
        where a.chamber_id=p_chamber_id and a.member_id=p_member_id
          and a.access_level in ('EDITOR','STEWARD'))
    );
$$;

create or replace function public.castle_revoke_chamber_access(
  p_actor_id uuid,p_chamber_id uuid,p_target_member_id uuid
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  chamber public.castle_chambers;
  event_id bigint;
begin
  if not exists(select 1 from public.members where id=p_actor_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  select * into chamber from public.castle_chambers where id=p_chamber_id for update;
  if not found then raise exception 'Chamber not found'; end if;
  if chamber.owner_id<>p_actor_id and not public.castle_has_permission(p_actor_id,'ADMIN_CHAMBERS') then
    raise exception 'Chamber ownership or ADMIN_CHAMBERS permission required';
  end if;
  delete from public.castle_chamber_access where chamber_id=p_chamber_id and member_id=p_target_member_id;
  update public.castle_chamber_invitations set status='revoked',responded_at=now()
    where chamber_id=p_chamber_id and invited_member_id=p_target_member_id and status in ('pending','accepted');
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('chamber_access_revoked','MODERATE',p_actor_id,p_target_member_id,
      jsonb_build_object('chamberId',p_chamber_id)) returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_actor_id,p_target_member_id,'CHAMBER_ACCESS_REVOKED',
      jsonb_build_object('chamberId',p_chamber_id),event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_target_member_id,event_id,'chamber_access','Chamber access was revoked',
      'Your access to a castle chamber has been revoked.');
  return jsonb_build_object('chamberId',p_chamber_id,'memberId',p_target_member_id,'revoked',true);
end;
$$;

create or replace function public.castle_update_oracle_settings(
  p_actor_id uuid,p_enabled boolean,p_voice_enabled boolean,
  p_max_history integer,p_memory_limit integer,p_maintenance_message text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  previous_values jsonb;
  next_values jsonb;
  event_id bigint;
begin
  if not public.castle_has_permission(p_actor_id,'ADMIN_ORACLE') then raise exception 'ADMIN_ORACLE permission required'; end if;
  if p_max_history not between 4 and 30 or p_memory_limit not between 4 and 40 then
    raise exception 'Oracle history and memory limits are outside allowed ranges';
  end if;
  if char_length(coalesce(p_maintenance_message,''))>300 then raise exception 'Oracle maintenance message is too long'; end if;
  select jsonb_build_object('enabled',enabled,'voiceEnabled',voice_enabled,
    'maxHistory',max_history,'memoryLimit',memory_limit,'maintenanceMessage',maintenance_message)
    into previous_values from public.castle_oracle_settings where id=1 for update;
  update public.castle_oracle_settings set enabled=p_enabled,voice_enabled=p_voice_enabled,
    max_history=p_max_history,memory_limit=p_memory_limit,
    maintenance_message=coalesce(nullif(trim(p_maintenance_message),''),'The Oracle is temporarily veiled.'),
    updated_by=p_actor_id,updated_at=now() where id=1;
  next_values:=jsonb_build_object('enabled',p_enabled,'voiceEnabled',p_voice_enabled,
    'maxHistory',p_max_history,'memoryLimit',p_memory_limit,
    'maintenanceMessage',coalesce(nullif(trim(p_maintenance_message),''),'The Oracle is temporarily veiled.'));
  insert into public.castle_realm_events(event_type,severity,actor_id,payload)
    values('oracle_settings_changed','MAJOR',p_actor_id,
      jsonb_build_object('previous',previous_values,'new',next_values)) returning id into event_id;
  insert into public.castle_audit_log(actor_id,action,previous_values,new_values,event_id)
    values(p_actor_id,'ORACLE_SETTINGS_CHANGED',previous_values,next_values,event_id);
  return next_values;
end;
$$;

create or replace function public.castle_mark_notifications_read(
  p_member_id uuid,p_notification_id bigint default null
) returns integer language plpgsql security definer set search_path=public as $$
declare
  changed integer;
begin
  if not exists(select 1 from public.members where id=p_member_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  if p_notification_id is null then
    update public.castle_notifications set read_at=now()
      where member_id=p_member_id and read_at is null;
  else
    update public.castle_notifications set read_at=now()
      where member_id=p_member_id and id=p_notification_id and read_at is null;
  end if;
  get diagnostics changed=row_count;
  return changed;
end;
$$;

create or replace function public.castle_request_family_link(
  p_member_id uuid,p_related_member_id uuid,p_relationship text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  link_id uuid;
  event_id bigint;
  relationship_name text:=lower(trim(coalesce(p_relationship,'')));
begin
  if p_member_id=p_related_member_id then raise exception 'A member cannot create a family link to self'; end if;
  if relationship_name not in ('partner','spouse','parent','child','sibling','family','guardian') then
    raise exception 'Invalid family relationship';
  end if;
  if not exists(select 1 from public.members where id=p_member_id and status='active' and is_banned=false)
     or not exists(select 1 from public.members where id=p_related_member_id and status='active' and is_banned=false) then
    raise exception 'Both members must be active';
  end if;
  insert into public.castle_family_links(member_id,related_member_id,relationship,status)
    values(p_member_id,p_related_member_id,relationship_name,'pending')
  on conflict(member_id,related_member_id,relationship) do update
    set status='pending',updated_at=now()
    where public.castle_family_links.status in ('declined','ended')
  returning id into link_id;
  if link_id is null then raise exception 'A pending or accepted family link already exists'; end if;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('family_link_requested','MINOR',p_member_id,p_related_member_id,
      jsonb_build_object('linkId',link_id,'relationship',relationship_name)) returning id into event_id;
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_related_member_id,event_id,'family_link','A family link request awaits',
      'A member has requested a '||relationship_name||' link with you.');
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_member_id,p_related_member_id,'FAMILY_LINK_REQUESTED',
      jsonb_build_object('linkId',link_id,'relationship',relationship_name),event_id);
  return jsonb_build_object('linkId',link_id,'status','pending','relationship',relationship_name);
end;
$$;

create or replace function public.castle_respond_family_link(
  p_member_id uuid,p_link_id uuid,p_accept boolean
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  link_row public.castle_family_links;
  event_id bigint;
  next_status text;
begin
  if not exists(select 1 from public.members where id=p_member_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  select * into link_row from public.castle_family_links
    where id=p_link_id and related_member_id=p_member_id for update;
  if not found then raise exception 'Family link request not found'; end if;
  if link_row.status<>'pending' then raise exception 'Family link request is no longer pending'; end if;
  next_status:=case when p_accept then 'accepted' else 'declined' end;
  update public.castle_family_links set status=next_status,updated_at=now() where id=p_link_id;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('family_link_'||next_status,'MINOR',p_member_id,link_row.member_id,
      jsonb_build_object('linkId',p_link_id,'relationship',link_row.relationship)) returning id into event_id;
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(link_row.member_id,event_id,'family_link','Your family link request was answered',
      case when p_accept then 'Your family link request was accepted.' else 'Your family link request was declined.' end);
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_member_id,link_row.member_id,'FAMILY_LINK_'||upper(next_status),
      jsonb_build_object('linkId',p_link_id,'relationship',link_row.relationship),event_id);
  return jsonb_build_object('linkId',p_link_id,'status',next_status);
end;
$$;

create or replace function public.castle_end_family_link(
  p_member_id uuid,p_link_id uuid
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  link_row public.castle_family_links;
  event_id bigint;
begin
  if not exists(select 1 from public.members where id=p_member_id and status='active' and is_banned=false) then
    raise exception 'Active Signet required';
  end if;
  select * into link_row from public.castle_family_links
    where id=p_link_id and (member_id=p_member_id or related_member_id=p_member_id) for update;
  if not found then raise exception 'Family link not found'; end if;
  if link_row.status not in ('accepted','pending') then raise exception 'Family link is already closed'; end if;
  update public.castle_family_links set status='ended',updated_at=now() where id=p_link_id;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('family_link_ended','MINOR',p_member_id,
      case when link_row.member_id=p_member_id then link_row.related_member_id else link_row.member_id end,
      jsonb_build_object('linkId',p_link_id,'relationship',link_row.relationship)) returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_member_id,
      case when link_row.member_id=p_member_id then link_row.related_member_id else link_row.member_id end,
      'FAMILY_LINK_ENDED',jsonb_build_object('linkId',p_link_id),event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(case when link_row.member_id=p_member_id then link_row.related_member_id else link_row.member_id end,
      event_id,'family_link','A family link was ended','A member has ended a family or partner link with you.');
  return jsonb_build_object('linkId',p_link_id,'status','ended');
end;
$$;

create or replace function public.castle_update_member_display_name(
  p_actor_id uuid,p_target_id uuid,p_display_name text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  target public.members;
  clean_name text:=nullif(trim(coalesce(p_display_name,'')),'');
  event_id bigint;
begin
  if not public.castle_has_permission(p_actor_id,'ADMIN_USERS') then raise exception 'ADMIN_USERS permission required'; end if;
  if clean_name is null or char_length(clean_name)>60 then raise exception 'Display name must contain 1 to 60 characters'; end if;
  select * into target from public.members where id=p_target_id for update;
  if not found then raise exception 'Member not found'; end if;
  if exists(select 1 from public.castle_authority_config where id=1 and sovereign_member_id=p_target_id)
     and not exists(select 1 from public.castle_authority_config where id=1 and sovereign_member_id=p_actor_id) then
    raise exception 'Delegated administrators cannot alter the configured sovereign account';
  end if;
  update public.members set display_name=clean_name,updated_at=now() where id=p_target_id;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('member_display_name_changed','MINOR',p_actor_id,p_target_id,
      jsonb_build_object('previous',target.display_name,'new',clean_name)) returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,event_id)
    values(p_actor_id,p_target_id,'MEMBER_DISPLAY_NAME_CHANGED',
      jsonb_build_object('displayName',target.display_name),jsonb_build_object('displayName',clean_name),event_id);
  return jsonb_build_object('memberId',p_target_id,'displayName',clean_name,'eventId',event_id);
end;
$$;

create or replace function public.castle_apply_registry_decree(
  p_actor_id uuid,p_target_id uuid,p_rank text,p_title_code text,
  p_chamber_name text,p_permissions text[],p_reason text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  rank_result jsonb;
  chamber_result jsonb;
  permission_result jsonb;
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Only the Emperor may issue a Royal Registry decree'; end if;
  rank_result:=public.castle_assign_rank(p_actor_id,p_target_id,p_rank,p_title_code,p_reason);
  chamber_result:=public.castle_assign_member_chamber(p_actor_id,p_target_id,p_chamber_name,p_reason);
  if p_actor_id=p_target_id then
    select coalesce(jsonb_agg(permission order by permission),'[]'::jsonb) into permission_result
      from public.member_permissions where member_id=p_target_id and granted=true and revoked_at is null;
  else
    permission_result:=public.castle_set_member_permissions(p_actor_id,p_target_id,coalesce(p_permissions,array[]::text[]),p_reason);
  end if;
  return jsonb_build_object('rank',rank_result,'chamber',chamber_result,'permissions',permission_result);
end;
$$;
create or replace function public.castle_set_rank_capacity(
  p_actor_id uuid,p_rank text,p_gender text,p_capacity integer,p_enabled boolean default true
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  current_count integer;
  event_id bigint;
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Only the Emperor may configure rank capacity'; end if;
  if p_rank not in ('Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor')
     or p_gender not in ('male','female','neutral') then raise exception 'Invalid rank capacity target'; end if;
  if p_capacity is not null and p_capacity<0 then raise exception 'Capacity cannot be negative'; end if;
  if p_rank='Emperor' and p_gender='male' and (p_capacity is distinct from 1 or p_enabled is distinct from true) then
    raise exception 'The Emperor seat is fixed at one active sovereign';
  end if;
  if p_rank='Emperor' and p_gender='neutral' and p_enabled then
    raise exception 'The neutral Emperor title is not assignable';
  end if;
  -- Lock the capacity row so a simultaneous title assignment cannot race
  -- a capacity reduction or disable operation.
  insert into public.castle_rank_capacity(rank_code,title_gender,capacity,enabled,updated_at)
    values(p_rank,p_gender,null,true,now())
    on conflict(rank_code,title_gender) do nothing;
  perform 1 from public.castle_rank_capacity
    where rank_code=p_rank and title_gender=p_gender
    for update;
  select count(*) into current_count from public.member_world_profiles
    where rank=p_rank and title_gender=p_gender;
  if p_capacity is not null and p_capacity<current_count then
    raise exception 'Capacity cannot be lower than the number of current title holders';
  end if;
  insert into public.castle_rank_capacity(rank_code,title_gender,capacity,enabled,updated_at)
    values(p_rank,p_gender,p_capacity,p_enabled,now())
  on conflict(rank_code,title_gender) do update set capacity=excluded.capacity,
    enabled=excluded.enabled,updated_at=now();
  insert into public.castle_realm_events(event_type,severity,actor_id,payload)
    values('rank_capacity_changed','MAJOR',p_actor_id,
      jsonb_build_object('rank',p_rank,'gender',p_gender,'capacity',p_capacity,'enabled',p_enabled))
    returning id into event_id;
  insert into public.castle_audit_log(actor_id,action,new_values,event_id)
    values(p_actor_id,'RANK_CAPACITY_CHANGED',
      jsonb_build_object('rank',p_rank,'gender',p_gender,'capacity',p_capacity,'enabled',p_enabled),event_id);
  return jsonb_build_object('rank',p_rank,'gender',p_gender,'capacity',p_capacity,'enabled',p_enabled);
end;
$$;

create or replace function public.castle_set_rank_challenge_mode(
  p_actor_id uuid,p_mode text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  old_mode text;
  event_id bigint;
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Only the Emperor may change rank challenge policy'; end if;
  if p_mode not in ('OFF','EMPEROR_ONLY','APPROVAL_REQUIRED','AUTOMATIC') then raise exception 'Invalid rank challenge mode'; end if;
  select rank_challenge_mode into old_mode from public.castle_authority_config where id=1 for update;
  update public.castle_authority_config set rank_challenge_mode=p_mode,updated_at=now() where id=1;
  insert into public.castle_realm_events(event_type,severity,actor_id,payload)
    values('rank_challenge_policy_changed','IMPERIAL',p_actor_id,
      jsonb_build_object('previous',old_mode,'new',p_mode)) returning id into event_id;
  insert into public.castle_audit_log(actor_id,action,previous_values,new_values,event_id)
    values(p_actor_id,'RANK_CHALLENGE_POLICY_CHANGED',
      jsonb_build_object('mode',old_mode),jsonb_build_object('mode',p_mode),event_id);
  return jsonb_build_object('rankChallengeMode',p_mode);
end;
$$;

alter table public.castle_rank_challenges
  add column if not exists target_member_id uuid references public.members(id) on delete cascade;
update public.castle_rank_challenges set target_member_id=challenger_id where target_member_id is null;
alter table public.castle_rank_challenges alter column target_member_id set not null;

create or replace function public.castle_submit_rank_challenge(
  p_actor_id uuid,p_target_member_id uuid,p_target_rank text,p_reason text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  profile public.member_world_profiles;
  cfg public.castle_authority_config;
  title_row public.castle_titles;
  sovereign_id uuid;
  challenge_id uuid;
  event_id bigint;
  challenge_status text:='pending';
  rank_result jsonb;
begin
  select * into cfg from public.castle_authority_config where id=1;
  if not found then raise exception 'Castle authority configuration missing'; end if;
  if cfg.rank_challenge_mode='OFF' then raise exception 'Rank challenges are disabled'; end if;
  if cfg.rank_challenge_mode in ('APPROVAL_REQUIRED','AUTOMATIC')
     and not public.castle_is_sovereign(cfg.sovereign_member_id) then
    raise exception 'An active configured Emperor is required for rank challenges';
  end if;
  if p_target_rank not in ('Baron','Viscount','Count','Marquis','Duke','King') then raise exception 'Invalid challenge rank'; end if;
  if not exists(select 1 from public.members where id=p_target_member_id and status='active' and is_banned=false) then raise exception 'Inactive or banned members cannot challenge for rank'; end if;
  select * into profile from public.member_world_profiles where member_id=p_target_member_id for update;
  if not found then raise exception 'Member profile not found'; end if;
  if public.castle_rank_level(p_target_rank)<=public.castle_rank_level(profile.rank) then
    raise exception 'A challenge must target a higher rank';
  end if;

  if cfg.rank_challenge_mode='EMPEROR_ONLY' and not public.castle_is_sovereign(p_actor_id) then
    raise exception 'Only the Emperor may initiate rank challenges in the current policy';
  end if;
  if cfg.rank_challenge_mode in ('APPROVAL_REQUIRED','AUTOMATIC') and p_actor_id<>p_target_member_id then
    raise exception 'Members must submit their own rank challenge';
  end if;

  if cfg.rank_challenge_mode in ('AUTOMATIC','EMPEROR_ONLY') then
    sovereign_id:=cfg.sovereign_member_id;
    if sovereign_id is null then raise exception 'Sovereign authority is not configured'; end if;
    select * into title_row from public.castle_titles
      where rank_code=p_target_rank and title_gender=profile.title_gender and enabled=true limit 1;
    if not found then raise exception 'No title is configured for this rank and title gender'; end if;
    rank_result:=public.castle_assign_rank(sovereign_id,p_target_member_id,p_target_rank,title_row.title_code,
      coalesce(p_reason,'Approved by configured rank challenge policy'));
    challenge_status:='completed';
  end if;

  insert into public.castle_rank_challenges(challenger_id,target_member_id,target_rank,status,reason,
    reviewed_by,reviewed_at)
  values(p_actor_id,p_target_member_id,p_target_rank,challenge_status,left(coalesce(p_reason,''),1000),
    case when challenge_status='completed' then sovereign_id else null end,
    case when challenge_status='completed' then now() else null end)
  returning id into challenge_id;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('rank_challenge_submitted',case when challenge_status='completed' then 'MAJOR' else 'MODERATE' end,
      p_actor_id,p_target_member_id,jsonb_build_object('challengeId',challenge_id,'targetRank',p_target_rank,'status',challenge_status))
    returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_actor_id,p_target_member_id,'RANK_CHALLENGE_SUBMITTED',
      jsonb_build_object('challengeId',challenge_id,'targetRank',p_target_rank,'status',challenge_status),event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_target_member_id,event_id,'rank_challenge','Rank challenge recorded',
      case when challenge_status='completed' then 'Your rank challenge has been completed.' else 'Your rank challenge awaits the Emperor''s review.' end);
  if challenge_status='pending' and cfg.sovereign_member_id is not null then
    insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
      values(cfg.sovereign_member_id,event_id,'rank_challenge_review','A rank challenge awaits review',
        'A member has requested promotion to '||p_target_rank||'. Review it in the Imperial Sanctum.');
  end if;

  return jsonb_build_object('challengeId',challenge_id,'status',challenge_status,
    'targetRank',p_target_rank,'targetMemberId',p_target_member_id,'rankResult',rank_result);
end;
$$;
create or replace function public.castle_review_rank_challenge(
  p_actor_id uuid,p_challenge_id uuid,p_approve boolean,p_reason text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  challenge public.castle_rank_challenges;
  profile public.member_world_profiles;
  title_row public.castle_titles;
  rank_result jsonb;
  event_id bigint;
  next_status text;
begin
  if not public.castle_is_sovereign(p_actor_id) then raise exception 'Only the Emperor may review rank challenges'; end if;
  select * into challenge from public.castle_rank_challenges where id=p_challenge_id for update;
  if not found then raise exception 'Rank challenge not found'; end if;
  if challenge.status<>'pending' then raise exception 'Rank challenge is no longer pending'; end if;

  if p_approve then
    select * into profile from public.member_world_profiles where member_id=challenge.target_member_id for update;
    if not found then raise exception 'Challenge target profile not found'; end if;
    if public.castle_rank_level(challenge.target_rank)<=public.castle_rank_level(profile.rank) then raise exception 'Challenge target rank is no longer higher than the member current rank'; end if;
    select * into title_row from public.castle_titles
      where rank_code=challenge.target_rank and title_gender=profile.title_gender and enabled=true limit 1;
    if not found then raise exception 'No title is configured for this rank and title gender'; end if;
    rank_result:=public.castle_assign_rank(p_actor_id,challenge.target_member_id,
      challenge.target_rank,title_row.title_code,coalesce(p_reason,challenge.reason));
    next_status:='completed';
  else
    next_status:='rejected';
  end if;

  update public.castle_rank_challenges set status=next_status,reviewed_by=p_actor_id,
    reviewed_at=now(),reason=coalesce(nullif(left(p_reason,1000),''),reason)
    where id=p_challenge_id;
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('rank_challenge_'||next_status,'MAJOR',p_actor_id,challenge.target_member_id,
      jsonb_build_object('challengeId',p_challenge_id,'targetRank',challenge.target_rank,'status',next_status))
    returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,new_values,event_id)
    values(p_actor_id,challenge.target_member_id,'RANK_CHALLENGE_'||upper(next_status),
      jsonb_build_object('challengeId',p_challenge_id,'targetRank',challenge.target_rank,'status',next_status),event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(challenge.target_member_id,event_id,'rank_challenge','Your rank challenge was reviewed',
      case when p_approve then 'The Emperor approved your rank challenge.' else 'The Emperor declined your rank challenge.' end);
  return jsonb_build_object('challengeId',p_challenge_id,'status',next_status,'rankResult',rank_result);
end;
$$;

-- Prevent application-level edits/deletions of permanent imperial records.
create or replace function public.prevent_castle_ledger_mutation()
returns trigger language plpgsql set search_path=public as $$
begin
  raise exception 'Imperial decrees, realm events and audit records are immutable';
end;
$$;
drop trigger if exists castle_audit_immutable on public.castle_audit_log;
create trigger castle_audit_immutable before update or delete on public.castle_audit_log
  for each row execute function public.prevent_castle_ledger_mutation();
drop trigger if exists imperial_decrees_immutable on public.imperial_decrees;
create trigger imperial_decrees_immutable before update or delete on public.imperial_decrees
  for each row execute function public.prevent_castle_ledger_mutation();
drop trigger if exists castle_events_immutable on public.castle_realm_events;
create trigger castle_events_immutable before update or delete on public.castle_realm_events
  for each row execute function public.prevent_castle_ledger_mutation();

alter table public.castle_oracle_settings enable row level security;
revoke all on public.castle_oracle_settings from anon,authenticated;
grant all on public.castle_oracle_settings to service_role;

revoke all on function public.castle_update_chamber_customization(uuid,uuid,jsonb) from public,anon,authenticated;
revoke all on function public.castle_set_chamber_access_level(uuid,uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.castle_can_edit_chamber(uuid,uuid) from public,anon,authenticated;
revoke all on function public.castle_invite_to_chamber(uuid,uuid,uuid,timestamptz) from public,anon,authenticated;
revoke all on function public.castle_respond_chamber_invitation(uuid,uuid,boolean) from public,anon,authenticated;
revoke all on function public.castle_revoke_chamber_access(uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function public.castle_mark_notifications_read(uuid,bigint) from public,anon,authenticated;
revoke all on function public.castle_request_family_link(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.castle_respond_family_link(uuid,uuid,boolean) from public,anon,authenticated;
revoke all on function public.castle_end_family_link(uuid,uuid) from public,anon,authenticated;
revoke all on function public.castle_update_oracle_settings(uuid,boolean,boolean,integer,integer,text) from public,anon,authenticated;
revoke all on function public.castle_update_member_display_name(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.castle_update_own_chamber(uuid,text) from public,anon,authenticated;
revoke all on function public.castle_assign_member_chamber(uuid,uuid,text,text) from public,anon,authenticated;
revoke all on function public.castle_apply_registry_decree(uuid,uuid,text,text,text,text[],text) from public,anon,authenticated;
revoke all on function public.castle_set_rank_capacity(uuid,text,text,integer,boolean) from public,anon,authenticated;
revoke all on function public.castle_set_rank_challenge_mode(uuid,text) from public,anon,authenticated;
revoke all on function public.castle_submit_rank_challenge(uuid,uuid,text,text) from public,anon,authenticated;
revoke all on function public.castle_review_rank_challenge(uuid,uuid,boolean,text) from public,anon,authenticated;

grant execute on function public.castle_update_chamber_customization(uuid,uuid,jsonb) to service_role;
grant execute on function public.castle_set_chamber_access_level(uuid,uuid,uuid,text) to service_role;
grant execute on function public.castle_can_edit_chamber(uuid,uuid) to service_role;
grant execute on function public.castle_invite_to_chamber(uuid,uuid,uuid,timestamptz) to service_role;
grant execute on function public.castle_respond_chamber_invitation(uuid,uuid,boolean) to service_role;
grant execute on function public.castle_revoke_chamber_access(uuid,uuid,uuid) to service_role;
grant execute on function public.castle_mark_notifications_read(uuid,bigint) to service_role;
grant execute on function public.castle_request_family_link(uuid,uuid,text) to service_role;
grant execute on function public.castle_respond_family_link(uuid,uuid,boolean) to service_role;
grant execute on function public.castle_end_family_link(uuid,uuid) to service_role;
grant execute on function public.castle_update_oracle_settings(uuid,boolean,boolean,integer,integer,text) to service_role;
grant execute on function public.castle_update_member_display_name(uuid,uuid,text) to service_role;
grant execute on function public.castle_update_own_chamber(uuid,text) to service_role;
grant execute on function public.castle_assign_member_chamber(uuid,uuid,text,text) to service_role;
grant execute on function public.castle_apply_registry_decree(uuid,uuid,text,text,text,text[],text) to service_role;
grant execute on function public.castle_set_rank_capacity(uuid,text,text,integer,boolean) to service_role;
grant execute on function public.castle_set_rank_challenge_mode(uuid,text) to service_role;
grant execute on function public.castle_submit_rank_challenge(uuid,uuid,text,text) to service_role;
grant execute on function public.castle_review_rank_challenge(uuid,uuid,boolean,text) to service_role;


-- Bind the single founder Signet as Emperor in one audited transaction.
create or replace function public.castle_bind_sovereign(
  p_member_id uuid,
  p_signet text
) returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  member_row public.members;
  profile public.member_world_profiles;
  cfg public.castle_authority_config;
  chamber_id uuid;
  event_id bigint;
  decree_id uuid;
  previous_values jsonb;
  chamber_name text;
  capacity_value integer;
  capacity_enabled boolean;
begin
  if p_member_id is null or nullif(trim(coalesce(p_signet,'')),'') is null then
    raise exception 'Founder Signet and member id are required';
  end if;

  select * into cfg from public.castle_authority_config where id=1 for update;
  if not found then raise exception 'Castle authority configuration is missing'; end if;
  if cfg.sovereign_member_id is not null and cfg.sovereign_member_id<>p_member_id then
    raise exception 'A different founder Signet is already bound as Emperor';
  end if;

  select * into member_row from public.members where id=p_member_id for update;
  if not found or member_row.status<>'active' or member_row.is_banned then
    raise exception 'Founder Signet must belong to an active member';
  end if;
  if member_row.signet<>p_signet then
    raise exception 'The supplied founder Signet does not match this member';
  end if;

  select * into profile from public.member_world_profiles where member_id=p_member_id for update;
  if not found then
    insert into public.member_world_profiles(
      member_id,rank,chamber,title,title_gender,title_code,floor_number
    ) values(p_member_id,'Commoner','Imperial Chamber','Commoner','neutral','commoner',1)
    returning * into profile;
  end if;

  if exists(select 1 from public.member_world_profiles
      where rank='Emperor' and member_id<>p_member_id) then
    raise exception 'Another legacy Emperor record remains; resolve it before binding the founder';
  end if;

  select capacity,enabled into capacity_value,capacity_enabled
    from public.castle_rank_capacity
    where rank_code='Emperor' and title_gender='male'
    for update;
  if not found or not capacity_enabled or coalesce(capacity_value,0)<1 then
    raise exception 'The male Emperor title capacity must be enabled with capacity one';
  end if;

  previous_values:=jsonb_build_object(
    'rank',profile.rank,'title',profile.title,'titleCode',profile.title_code,
    'floor',profile.floor_number,'chamber',profile.chamber
  );
  chamber_name:=coalesce(nullif(trim(profile.chamber),''),'Imperial Chamber');
  if chamber_name='Unchosen Chamber' then chamber_name:='Imperial Chamber'; end if;

  update public.member_world_profiles
    set rank='Emperor',title='Emperor',title_code='emperor',
        title_gender='male',floor_number=3,chamber=chamber_name,updated_at=now()
    where member_id=p_member_id;

  update public.castle_authority_config
    set sovereign_member_id=p_member_id,updated_at=now()
    where id=1;

  insert into public.castle_chambers(
    owner_id,chamber_key,display_name,floor_number,theme_tier,
    visibility_state,rank_requirement,access_policy,invitation_policy,status
  ) values(
    p_member_id,'member:'||p_member_id::text,chamber_name,3,'imperial',
    'DISCOVERABLE_LOCKED','Emperor','OWNER_AND_INVITED','SOVEREIGN','active'
  )
  on conflict(chamber_key) do update set
    display_name=excluded.display_name,floor_number=3,theme_tier='imperial',
    rank_requirement='Emperor',access_policy='OWNER_AND_INVITED',
    invitation_policy='SOVEREIGN',status='active',updated_at=now()
  where public.castle_chambers.owner_id=p_member_id
  returning id into chamber_id;
  if chamber_id is null then raise exception 'The founder chamber key is already owned by another member'; end if;

  insert into public.member_permissions(
    member_id,permission,granted,metadata,granted_by,granted_by_member_id,
    revoked_at,expires_at,updated_at
  ) values(
    p_member_id,'chamber.imperial',true,
    jsonb_build_object('reason','Founder Signet bootstrap'),
    'system',p_member_id,null,null,now()
  )
  on conflict(member_id,permission) do update set
    granted=true,metadata=excluded.metadata,granted_by='system',
    granted_by_member_id=p_member_id,revoked_at=null,expires_at=null,updated_at=now();

  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('sovereign_signet_bound','IMPERIAL',p_member_id,p_member_id,
      jsonb_build_object('signet',p_signet,'previous',previous_values,
        'new',jsonb_build_object('rank','Emperor','title','Emperor','floor',3,'chamber',chamber_name)))
    returning id into event_id;
  insert into public.imperial_decrees(
    actor_id,target_id,action,previous_values,new_values,reason,realm_event_id
  ) values(
    p_member_id,p_member_id,'SOVEREIGN_SIGNET_BOUND',previous_values,
    jsonb_build_object('rank','Emperor','title','Emperor','floor',3,'chamber',chamber_name),
    'Founder Signet bootstrap',event_id
  ) returning id into decree_id;
  insert into public.castle_audit_log(
    actor_id,target_id,action,previous_values,new_values,reason,source,decree_id,event_id
  ) values(
    p_member_id,p_member_id,'SOVEREIGN_SIGNET_BOUND',previous_values,
    jsonb_build_object('rank','Emperor','title','Emperor','floor',3,'chamber',chamber_name),
    'Founder Signet bootstrap','system',decree_id,event_id
  );
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_member_id,event_id,'sovereign','Your Founder Signet is bound',
      'Your Signet is now recognized as the sole Emperor of the Netherworld Castle.');

  return jsonb_build_object(
    'memberId',p_member_id,'chamberId',chamber_id,'rank','Emperor',
    'title','Emperor','floor',3,'sovereign',true,'eventId',event_id,'decreeId',decree_id
  );
end;
$$;

revoke all on function public.castle_bind_sovereign(uuid,text) from public,anon,authenticated;
grant execute on function public.castle_bind_sovereign(uuid,text) to service_role;

-- Promote important imperial events into the castle-wide announcement feed.
-- Sensitive moderation and permission changes remain private; only the
-- explicit public-decree event types are broadcast to the realm.
create or replace function public.broadcast_castle_realm_event()
returns trigger
language plpgsql
security definer
set search_path=public
as $$
declare
  announcement text;
begin
  announcement:=case
    when new.event_type='rank_title_granted' then
      'A noble title has been granted: '||coalesce(new.payload->'new'->>'title',new.payload->'new'->>'rank','a new rank')||'.'
    when new.event_type='member_chamber_assigned' then
      'An Imperial chamber assignment has been proclaimed.'
    when new.event_type='rank_challenge_rejected' then
      'A rank challenge has been reviewed by the Emperor.'
    when new.event_type='rank_challenge_policy_changed' then
      'The Emperor has changed the rank challenge policy to '||coalesce(new.payload->>'new','a new policy')||'.'
    when new.event_type='rank_capacity_changed' then
      'The Emperor has revised noble title capacity.'
    when new.event_type='sovereign_signet_bound' then
      'The Founder Signet has been bound as the sole Emperor of the Netherworld Castle.'
    else null
  end;

  if announcement is null then return new; end if;

  insert into public.world_broadcast_events(
    event_key,location,message,voice_line,audience,payload,broadcast_id
  ) values(
    'castle-event-'||new.id::text,'castle',announcement,announcement,'all',
    jsonb_build_object(
      'type','imperial_event','realmEventId',new.id,
      'eventType',new.event_type,'severity',new.severity,
      'targetId',new.target_id
    ),null
  );

  insert into public.castle_notifications(
    member_id,event_id,notification_type,title,message
  )
  select m.id,new.id,'realm_event','An Imperial decree has been proclaimed',announcement
  from public.members m
  where m.status='active' and m.is_banned=false
    and (new.actor_id is null or m.id<>new.actor_id)
    and (new.target_id is null or m.id<>new.target_id);

  return new;
end;
$$;

drop trigger if exists castle_realm_event_broadcast on public.castle_realm_events;
create trigger castle_realm_event_broadcast
after insert on public.castle_realm_events
for each row execute function public.broadcast_castle_realm_event();

revoke all on function public.broadcast_castle_realm_event() from public,anon,authenticated;
grant execute on function public.broadcast_castle_realm_event() to service_role;

-- Publish an in-app decree atomically. Telegram is an optional relay and is
-- deliberately kept outside this transaction so a missing bot never blocks
-- the castle announcement system.
create or replace function public.castle_publish_broadcast(
  p_actor_id uuid,
  p_message text
) returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  broadcast_id bigint;
  event_id bigint;
  notification_count integer:=0;
  clean_message text:=left(trim(coalesce(p_message,'')),4000);
begin
  if p_actor_id is null or not public.castle_has_permission(p_actor_id,'ADMIN_BROADCAST') then
    raise exception 'ADMIN_BROADCAST permission required';
  end if;
  if not exists(select 1 from public.members where id=p_actor_id and status='active' and is_banned=false) then
    raise exception 'An active castle administrator is required';
  end if;
  if clean_message='' then raise exception 'Broadcast message is empty'; end if;

  insert into public.broadcasts(message,created_by,status)
    values(clean_message,p_actor_id::text,'published')
    returning id into broadcast_id;

  insert into public.castle_realm_events(event_type,severity,actor_id,payload)
    values('realm_broadcast','MAJOR',p_actor_id,
      jsonb_build_object('message',clean_message,'broadcastId',broadcast_id))
    returning id into event_id;

  insert into public.world_broadcast_events(
    event_key,location,message,voice_line,audience,payload,broadcast_id
  ) values(
    'imperial-decree-'||broadcast_id::text,'castle',clean_message,clean_message,'all',
    jsonb_build_object('type','imperial_decree','actorId',p_actor_id),broadcast_id::text
  );

  insert into public.castle_audit_log(
    actor_id,action,new_values,source,event_id
  ) values(
    p_actor_id,'REALM_BROADCAST_PUBLISHED',
    jsonb_build_object('message',clean_message,'broadcastId',broadcast_id),
    'api',event_id
  );

  insert into public.castle_notifications(
    member_id,event_id,notification_type,title,message
  )
  select id,event_id,'broadcast','A Realm-wide decree has been proclaimed',clean_message
  from public.members
  where status='active' and is_banned=false;
  get diagnostics notification_count=row_count;

  return jsonb_build_object(
    'broadcastId',broadcast_id,'eventId',event_id,
    'notificationCount',notification_count,'published',true
  );
end;
$$;

revoke all on function public.castle_publish_broadcast(uuid,text) from public,anon,authenticated;
grant execute on function public.castle_publish_broadcast(uuid,text) to service_role;


-- Protect the configured Emperor account from delegated moderation actions.
-- The moderation API is permission-gated, but this database guard also blocks
-- direct service-role misuse and future route regressions.
create or replace function public.moderate_member(
  p_member_id uuid,
  p_action text,
  p_reason text default null,
  p_effects jsonb default null
)
returns public.members
language plpgsql
security definer
set search_path=public
as $$
declare
  result public.members;
  normalized_action text:=lower(trim(coalesce(p_action,'')));
  normalized_reason text:=nullif(left(coalesce(p_reason,''),1000),'');
begin
  if exists(select 1 from public.castle_authority_config
      where id=1 and sovereign_member_id=p_member_id) then
    raise exception 'The configured sovereign account is protected from moderation';
  end if;
  if normalized_action not in ('flag','unflag','ban','unban','activate','deactivate','effect','note') then
    raise exception 'Invalid moderation action';
  end if;
  update public.members
  set
    is_flagged=case when normalized_action='flag' then true when normalized_action='unflag' then false else is_flagged end,
    is_banned=case when normalized_action='ban' then true when normalized_action='unban' then false else is_banned end,
    status=case when normalized_action='activate' then 'active' when normalized_action='deactivate' then 'inactive' else status end,
    effects=case when normalized_action='effect' then coalesce(p_effects,'{}'::jsonb) else effects end,
    notes=case when normalized_action='note' then normalized_reason else notes end,
    updated_at=now()
  where id=p_member_id
  returning * into result;
  if not found then return null; end if;
  insert into public.moderation_actions(member_id,action,reason)
    values(p_member_id,normalized_action,normalized_reason);
  return result;
end;
$$;

revoke all on function public.moderate_member(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.moderate_member(uuid,text,text,jsonb) to service_role;

commit;

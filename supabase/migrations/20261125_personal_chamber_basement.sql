-- Personal Chambers of Souls always reside in the Basement (B1).
-- Rank floor remains separate metadata for the member's noble standing.
-- Invited guests are not blocked by the owner's rank; access lists and invitations
-- are the authority for private personal chambers.

begin;

update public.castle_chambers
set floor_number=0,rank_requirement=null,updated_at=now()
where chamber_key like 'member:%';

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
  chamber_id uuid;
  previous jsonb;
  next_values jsonb;
  target_floor smallint;
  tier_value text;
  chamber_name text;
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

  -- Serialize assignments for the same rank/title-gender so concurrent grants
  -- cannot exceed the configured capacity.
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
  tier_value:=case p_rank when 'Emperor' then 'imperial' when 'King' then 'royal'
    when 'Duke' then 'duke' when 'Marquis' then 'marquis' when 'Count' then 'count'
    when 'Viscount' then 'viscount' when 'Baron' then 'baron' else 'common' end;
  previous:=jsonb_build_object('rank',profile.rank,'title',profile.title,'titleCode',profile.title_code,
    'gender',profile.title_gender,'rankFloor',profile.floor_number,'personalChamberFloor',0);
  update public.member_world_profiles set rank=p_rank,title=title_row.display_title,
    title_code=p_title_code,title_gender=title_row.title_gender,floor_number=target_floor,updated_at=now()
    where member_id=p_target_id;

  chamber_name:=coalesce(nullif(trim(profile.chamber),''),'Chamber of Souls');
  insert into public.castle_chambers(owner_id,chamber_key,display_name,floor_number,theme_tier,
    visibility_state,rank_requirement,access_policy)
  values(p_target_id,'member:'||p_target_id::text,chamber_name,0,tier_value,
    'DISCOVERABLE_LOCKED',null,'OWNER_AND_INVITED')
  on conflict(chamber_key) do update set
    floor_number=0,theme_tier=excluded.theme_tier,rank_requirement=null,updated_at=now()
  where public.castle_chambers.owner_id=p_target_id
  returning id into chamber_id;
  if chamber_id is null then raise exception 'The personal chamber key is already owned by another member'; end if;

  next_values:=jsonb_build_object('rank',p_rank,'title',title_row.display_title,'titleCode',p_title_code,
    'gender',title_row.title_gender,'rankFloor',target_floor,'personalChamberFloor',0,'themeTier',tier_value);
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
      'You are now '||title_row.display_title||'. Your rank floor has been updated; your personal Chamber of Souls remains in the Basement with a new theme tier.');
  return jsonb_build_object('memberId',p_target_id,'rank',p_rank,'title',title_row.display_title,
    'floor',target_floor,'chamberFloor',0,'themeTier',tier_value,'chamberId',chamber_id,'eventId',event_id,'decreeId',decree_id);
end;
$$;
create or replace function public.castle_update_own_chamber(
  p_member_id uuid,p_chamber_name text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  member_row public.members;
  profile public.member_world_profiles;
  clean_name text:=nullif(trim(coalesce(p_chamber_name,'')),'');
  floor_value smallint;
  tier_value text;
  chamber_id uuid;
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
  values(p_member_id,'member:'||p_member_id::text,clean_name,0,tier_value,
    'DISCOVERABLE_LOCKED',null,'OWNER_AND_INVITED')
  on conflict(chamber_key) do update set display_name=excluded.display_name,
    floor_number=0,theme_tier=excluded.theme_tier,rank_requirement=null,updated_at=now()
  where public.castle_chambers.owner_id=p_member_id
  returning id into chamber_id;
  if chamber_id is null then raise exception 'The personal chamber key is already owned by another member'; end if;

  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('personal_chamber_changed','MINOR',p_member_id,p_member_id,
      jsonb_build_object('previous',previous_name,'new',clean_name,'floor',0,'rankFloor',floor_value,'themeTier',tier_value))
    returning id into event_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,event_id)
    values(p_member_id,p_member_id,'PERSONAL_CHAMBER_CHANGED',
      jsonb_build_object('chamber',previous_name),
      jsonb_build_object('chamber',clean_name,'floor',0,'rankFloor',floor_value,'themeTier',tier_value),event_id);
  return jsonb_build_object('chamber',clean_name,'floor',0,'rankFloor',floor_value,'themeTier',tier_value,
    'chamberId',chamber_id,'eventId',event_id);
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

  previous:=jsonb_build_object('chamber',profile.chamber,'personalChamberFloor',0,'rankFloor',profile.floor_number);
  update public.member_world_profiles set chamber=clean_name,floor_number=floor_value,updated_at=now()
    where member_id=p_target_id;
  insert into public.castle_chambers(owner_id,chamber_key,display_name,floor_number,theme_tier,
    visibility_state,rank_requirement,access_policy)
  values(p_target_id,'member:'||p_target_id::text,clean_name,0,tier_value,
    'DISCOVERABLE_LOCKED',null,'OWNER_AND_INVITED')
  on conflict(chamber_key) do update set display_name=excluded.display_name,
    floor_number=0,theme_tier=excluded.theme_tier,rank_requirement=null,updated_at=now()
  where public.castle_chambers.owner_id=p_target_id
  returning * into chamber;
  if chamber.id is null then raise exception 'The personal chamber key is already owned by another member'; end if;

  next_values:=jsonb_build_object('chamber',clean_name,'floor',0,'rankFloor',floor_value,'themeTier',tier_value);
  insert into public.castle_realm_events(event_type,severity,actor_id,target_id,payload)
    values('member_chamber_assigned','MAJOR',p_actor_id,p_target_id,
      jsonb_build_object('previous',previous,'new',next_values)) returning id into event_id;
  insert into public.imperial_decrees(actor_id,target_id,action,previous_values,new_values,reason,realm_event_id)
    values(p_actor_id,p_target_id,'CHAMBER_ASSIGNED',previous,next_values,left(coalesce(p_reason,''),1000),event_id)
    returning id into decree_id;
  insert into public.castle_audit_log(actor_id,target_id,action,previous_values,new_values,reason,source,decree_id,event_id)
    values(p_actor_id,p_target_id,'CHAMBER_ASSIGNED',previous,next_values,left(coalesce(p_reason,''),1000),'api',decree_id,event_id);
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_target_id,event_id,'chamber','Your Chamber of Souls has been assigned',
      'The Emperor has assigned your personal Chamber of Souls in the Basement: '||clean_name||'.');
  return jsonb_build_object('memberId',p_target_id,'chamberId',chamber.id,'chamber',clean_name,
    'floor',0,'rankFloor',floor_value,'themeTier',tier_value,'eventId',event_id,'decreeId',decree_id);
end;
$$;

create or replace function public.castle_bind_sovereign(
  p_member_id uuid,p_signet text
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

  if exists(select 1 from public.member_world_profiles where rank='Emperor' and member_id<>p_member_id) then
    raise exception 'Another legacy Emperor record remains; resolve it before binding the founder';
  end if;

  select capacity,enabled into capacity_value,capacity_enabled
    from public.castle_rank_capacity where rank_code='Emperor' and title_gender='male' for update;
  if not found or not capacity_enabled or coalesce(capacity_value,0)<1 then
    raise exception 'The male Emperor title capacity must be enabled with capacity one';
  end if;

  previous_values:=jsonb_build_object(
    'rank',profile.rank,'title',profile.title,'titleCode',profile.title_code,
    'rankFloor',profile.floor_number,'chamber',profile.chamber
  );
  chamber_name:=coalesce(nullif(trim(profile.chamber),''),'Imperial Chamber');
  if chamber_name='Unchosen Chamber' then chamber_name:='Imperial Chamber'; end if;

  update public.member_world_profiles
    set rank='Emperor',title='Emperor',title_code='emperor',
        title_gender='male',floor_number=3,chamber=chamber_name,updated_at=now()
    where member_id=p_member_id;

  update public.castle_authority_config set sovereign_member_id=p_member_id,updated_at=now() where id=1;

  insert into public.castle_chambers(
    owner_id,chamber_key,display_name,floor_number,theme_tier,
    visibility_state,rank_requirement,access_policy,invitation_policy,status
  ) values(
    p_member_id,'member:'||p_member_id::text,chamber_name,0,'imperial',
    'DISCOVERABLE_LOCKED',null,'OWNER_AND_INVITED','SOVEREIGN','active'
  )
  on conflict(chamber_key) do update set
    display_name=excluded.display_name,floor_number=0,theme_tier='imperial',
    rank_requirement=null,access_policy='OWNER_AND_INVITED',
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
        'new',jsonb_build_object('rank','Emperor','title','Emperor','rankFloor',3,'personalChamberFloor',0,'chamber',chamber_name)))
    returning id into event_id;
  insert into public.imperial_decrees(
    actor_id,target_id,action,previous_values,new_values,reason,realm_event_id
  ) values(
    p_member_id,p_member_id,'SOVEREIGN_SIGNET_BOUND',previous_values,
    jsonb_build_object('rank','Emperor','title','Emperor','rankFloor',3,'personalChamberFloor',0,'chamber',chamber_name),
    'Founder Signet bootstrap',event_id
  ) returning id into decree_id;
  insert into public.castle_audit_log(
    actor_id,target_id,action,previous_values,new_values,reason,source,decree_id,event_id
  ) values(
    p_member_id,p_member_id,'SOVEREIGN_SIGNET_BOUND',previous_values,
    jsonb_build_object('rank','Emperor','title','Emperor','rankFloor',3,'personalChamberFloor',0,'chamber',chamber_name),
    'Founder Signet bootstrap','system',decree_id,event_id
  );
  insert into public.castle_notifications(member_id,event_id,notification_type,title,message)
    values(p_member_id,event_id,'sovereign','Your Founder Signet is bound',
      'Your Signet is now recognized as the sole Emperor of the Netherworld Castle.');

  return jsonb_build_object(
    'memberId',p_member_id,'chamberId',chamber_id,'rank','Emperor',
    'title','Emperor','floor',3,'chamberFloor',0,'sovereign',true,'eventId',event_id,'decreeId',decree_id
  );
end;
$$;

revoke all on function public.castle_bind_sovereign(uuid,text) from public,anon,authenticated;
grant execute on function public.castle_bind_sovereign(uuid,text) to service_role;

commit;

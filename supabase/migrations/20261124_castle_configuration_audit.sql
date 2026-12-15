-- Castle configuration changes are permission-checked and ledgered atomically.
-- Apply after 20261122_castle_authority_runtime.sql and 20261123_castle_staff_security.sql.

begin;

create or replace function public.castle_update_realm_config(
  p_actor_id uuid,
  p_changes jsonb,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  config_row public.realm_config;
  previous_state jsonb;
  new_state jsonb;
  event_ref bigint;
  decree_ref uuid;
  sovereign boolean;
  has_gallery_change boolean;
  has_system_change boolean;
  reason_text text;
begin
  if p_actor_id is null or p_changes is null or jsonb_typeof(p_changes)<>'object'
     or p_changes='{}'::jsonb then
    raise exception 'A valid actor and non-empty configuration object are required';
  end if;

  if exists (
    select 1 from jsonb_object_keys(p_changes) as supplied(key)
    where supplied.key not in ('hallOfFame','galleryPortalClips','featuredCollections','specialEffects','timeCycleEnabled')
  ) then
    raise exception 'The configuration contains an unsupported field';
  end if;

  has_gallery_change := p_changes ?| array['hallOfFame','galleryPortalClips','featuredCollections'];
  has_system_change := p_changes ?| array['specialEffects','timeCycleEnabled'];
  sovereign := public.castle_is_sovereign(p_actor_id);

  if not sovereign then
    if has_gallery_change and not public.castle_has_permission(p_actor_id,'ADMIN_GALLERY') then
      raise exception 'ADMIN_GALLERY permission required';
    end if;
    if has_system_change and not public.castle_has_permission(p_actor_id,'ADMIN_SYSTEM') then
      raise exception 'ADMIN_SYSTEM permission required';
    end if;
  end if;

  if p_changes ? 'hallOfFame' and jsonb_typeof(p_changes->'hallOfFame')<>'array' then
    raise exception 'Hall of Fame configuration must be an array';
  end if;
  if p_changes ? 'galleryPortalClips' and jsonb_typeof(p_changes->'galleryPortalClips')<>'array' then
    raise exception 'Gallery portal clips configuration must be an array';
  end if;
  if p_changes ? 'featuredCollections' and jsonb_typeof(p_changes->'featuredCollections')<>'array' then
    raise exception 'Featured collections configuration must be an array';
  end if;
  if p_changes ? 'specialEffects' then
    if jsonb_typeof(p_changes->'specialEffects')<>'object'
       or coalesce(p_changes->'specialEffects'->>'active','none') not in ('none','blood','ash','oracle') then
      raise exception 'Invalid castle atmosphere effect';
    end if;
  end if;
  if p_changes ? 'timeCycleEnabled' and jsonb_typeof(p_changes->'timeCycleEnabled')<>'boolean' then
    raise exception 'Time cycle setting must be boolean';
  end if;

  select * into config_row
  from public.realm_config
  where id=1
  for update;
  if not found then
    raise exception 'Castle configuration record is missing';
  end if;

  previous_state := to_jsonb(config_row);
  reason_text := nullif(left(trim(coalesce(p_reason,'')),500),'');
  update public.realm_config
  set hall_of_fame = case when p_changes ? 'hallOfFame' then p_changes->'hallOfFame' else hall_of_fame end,
      gallery_portal_clips = case when p_changes ? 'galleryPortalClips' then p_changes->'galleryPortalClips' else gallery_portal_clips end,
      featured_collections = case when p_changes ? 'featuredCollections' then p_changes->'featuredCollections' else featured_collections end,
      special_effects = case when p_changes ? 'specialEffects' then p_changes->'specialEffects' else special_effects end,
      time_cycle_enabled = case when p_changes ? 'timeCycleEnabled' then (p_changes->>'timeCycleEnabled')::boolean else time_cycle_enabled end,
      updated_at = now()
  where id=1
  returning to_jsonb(realm_config.*) into new_state;

  insert into public.castle_realm_events(event_type,severity,actor_id,payload)
  values (
    'realm_configuration_changed','MAJOR',p_actor_id,
    jsonb_build_object('previous',previous_state,'new',new_state,'reason',reason_text)
  )
  returning id into event_ref;

  if sovereign then
    insert into public.imperial_decrees(actor_id,action,previous_values,new_values,reason,realm_event_id)
    values (p_actor_id,'REALM_CONFIGURATION_CHANGED',previous_state,new_state,reason_text,event_ref)
    returning id into decree_ref;
  end if;

  insert into public.castle_audit_log(
    actor_id,action,previous_values,new_values,reason,source,decree_id,event_id
  ) values (
    p_actor_id,'REALM_CONFIGURATION_CHANGED',previous_state,new_state,reason_text,'api',decree_ref,event_ref
  );

  return jsonb_build_object(
    'config',new_state,
    'eventId',event_ref,
    'decreeId',decree_ref
  );
end;
$$;

revoke all on function public.castle_update_realm_config(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.castle_update_realm_config(uuid,jsonb,text) to service_role;

commit;

-- NETHERWORLD CASTLE — castle-only world and household migration
-- Run after COMPLETE_SCHEMA.sql and MIGRATION_UNIFIED_REALM_2026-11-19.sql.
-- This migration preserves existing member records and historical interaction rows.
begin;

-- Reclassify existing inhabitants as castle household staff and guards.
alter table public.world_npcs drop constraint if exists world_npcs_location_check;

update public.world_npcs
set location = case
  when name ilike '%Mara the Bone-Merchant%' then 'grand_hall'
  when name ilike '%Ashen Beggar%' then 'grand_hall'
  when name ilike '%Wailing Huntsman%' then 'castle_gate'
  when name ilike '%Hollow Stag-Keeper%' then 'gallery_wing'
  when name ilike '%Veiled Acolyte%' then 'imperial_sanctum'
  when name ilike '%Keeper of Ashes%' then 'gallery_wing'
  else 'grand_hall'
end;

update public.world_npcs
set
  name = case
    when name ilike '%Mara the Bone-Merchant%' then 'Mara, Senior Chambermaid'
    when name ilike '%Ashen Beggar%' then 'The Ashen Guide'
    when name ilike '%Wailing Huntsman%' then 'Captain Rowan, Gate Guard'
    when name ilike '%Hollow Stag-Keeper%' then 'The Stag-Keeper, Gallery Attendant'
    when name ilike '%Veiled Acolyte%' then 'The Veiled Imperial Attendant'
    when name ilike '%Keeper of Ashes%' then 'Keeper of Ashes, Archive Attendant'
    else name
  end,
  description = case
    when name ilike '%Mara the Bone-Merchant%' then 'A senior chambermaid responsible for preparing guest chambers, maintaining household order, and assisting visitors on the first floor.'
    when name ilike '%Ashen Beggar%' then 'A quiet castle guide who knows the public halls, stairways, galleries, and ceremonial routes throughout the keep.'
    when name ilike '%Wailing Huntsman%' then 'A disciplined gate guard who welcomes arrivals, verifies entry standing, and directs visitors to the Grand Guest Hall.'
    when name ilike '%Hollow Stag-Keeper%' then 'A composed gallery attendant who assists visitors with the ten archive corridors and the Hall of Fame.'
    when name ilike '%Veiled Acolyte%' then 'A formal imperial attendant who serves the Imperial Sanctum and guides authorized visitors to the proper chambers.'
    when name ilike '%Keeper of Ashes%' then 'An archive attendant who maintains gallery records, collection order, and the Hall of Fame.'
    else description
  end,
  faction = 'Castle Household',
  personality = case
    when name ilike '%Mara the Bone-Merchant%' then 'Warm, attentive, discreet, and meticulous about household service.'
    when name ilike '%Ashen Beggar%' then 'Soft-spoken, patient, observant, and knowledgeable about castle routes.'
    when name ilike '%Wailing Huntsman%' then 'Formal, vigilant, courteous, and firm about entry permissions.'
    when name ilike '%Hollow Stag-Keeper%' then 'Measured, knowledgeable, and protective of the gallery collections.'
    when name ilike '%Veiled Acolyte%' then 'Ceremonial, composed, respectful, and mindful of imperial privacy.'
    when name ilike '%Keeper of Ashes%' then 'Scholarly, reserved, and precise about archive matters.'
    else coalesce(personality,'Courteous and attentive to castle duties.')
  end,
  available_actions = array['talk','help','navigate']::text[],
  rank_requirement = null,
  required_permission = case when name ilike '%Veiled Acolyte%' then 'chamber.imperial' else null end,
  metadata = coalesce(metadata,'{}'::jsonb) || case
    when name ilike '%Mara the Bone-Merchant%' then jsonb_build_object(
      'legacy_name','Mara the Bone-Merchant','role','senior_chambermaid',
      'destination','First Floor Guest Chambers',
      'directions','From the Grand Hall, follow the eastern household corridor to the guest chambers.'
    )
    when name ilike '%Ashen Beggar%' then jsonb_build_object(
      'legacy_name','The Ashen Beggar','role','castle_guide',
      'destination','Oracle Walkway',
      'directions','Remain on the First Floor and follow the western gallery passage to the Oracle Walkway.'
    )
    when name ilike '%Wailing Huntsman%' then jsonb_build_object(
      'legacy_name','The Wailing Huntsman','role','gate_guard',
      'destination','Grand Guest Hall',
      'directions','Pass through the inner gate and continue along the main entrance passage to the Grand Guest Hall.'
    )
    when name ilike '%Hollow Stag-Keeper%' then jsonb_build_object(
      'legacy_name','The Hollow Stag-Keeper','role','gallery_attendant',
      'destination','Second Floor Gallery Wing',
      'directions','Take the main staircase to the Second Floor. The ten gallery corridors branch from the Gallery Wing.'
    )
    when name ilike '%Veiled Acolyte%' then jsonb_build_object(
      'legacy_name','The Veiled Acolyte','role','imperial_attendant',
      'destination','Imperial Chamber',
      'directions','The Imperial Chamber lies within the Third Floor Imperial Sanctum. Entry is restricted by imperial permission.'
    )
    when name ilike '%Keeper of Ashes%' then jsonb_build_object(
      'legacy_name','The Keeper of Ashes','role','archive_attendant',
      'destination','Hall of Fame',
      'directions','Proceed to the Second Floor Gallery Wing and follow the gold-trimmed corridor to the Hall of Fame.'
    )
    else jsonb_build_object('role',coalesce(metadata->>'role','castle_staff'))
  end,
  updated_at = now();

alter table public.world_npcs
  add constraint world_npcs_location_check
  check (location in (
    'castle_gate','grand_hall','oracle_walkway','envoy_walkway',
    'community_hall','gallery_wing','chamber_of_souls','imperial_sanctum'
  ));

alter table public.world_npcs
  alter column available_actions set default array['talk','help','navigate']::text[];

-- The Imperial Attendant is visible only to members explicitly permitted into the Sanctum.
update public.world_npcs
set required_permission = 'chamber.imperial', rank_requirement = null, updated_at = now()
where metadata->>'role' = 'imperial_attendant';

insert into public.member_permissions(member_id,permission,granted,granted_by,metadata)
select member_id,'chamber.imperial',true,'system',jsonb_build_object('reason','Initial sovereign access to the Imperial Sanctum')
from public.member_world_profiles
where rank = 'Emperor'
on conflict(member_id,permission) do update
set granted = true, updated_at = now();

-- The old gameplay catalog and quest records are retained as inactive history.
update public.world_trade_catalog set active = false, updated_at = now() where active = true;
update public.world_quests set active = false, updated_at = now() where active = true;
update public.gallery_reward_pool set active = false where active = true;
update public.member_world_quests
set status = 'abandoned', updated_at = now()
where status in ('active','completed');

-- No public or service API should be able to invoke the retired RPG reward loops.
do $$
declare fn record;
begin
  for fn in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'resolve_world_interaction',
        'sacrifice_soul_tribute',
        'sync_world_quest_progress',
        'resolve_world_quest'
      )
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', fn.signature);
  end loop;
end;
$$;

-- Safe replacement interaction: talk, household assistance, and castle directions only.
create or replace function public.resolve_castle_staff_interaction(
  p_member_id uuid,
  p_location text,
  p_npc_id uuid,
  p_interaction text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  npc public.world_npcs;
  profile public.member_world_profiles;
  v_role text;
  v_destination text;
  v_directions text;
  v_message text;
begin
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

  select * into npc
  from public.world_npcs
  where id = p_npc_id and location = p_location and active = true
  for update;
  if not found then raise exception 'Castle staff member not found'; end if;

  select * into profile
  from public.member_world_profiles
  where member_id = p_member_id;
  if not found then raise exception 'Member profile not found'; end if;

  if npc.rank_requirement is not null
     and array_position(array['Commoner','Baron','Viscount','Count','Marquis','Duke','King','Emperor'],profile.rank)
       < array_position(array['Commoner','Baron','Viscount','Count','Marquise','King','Emperor'],npc.rank_requirement) then
    raise exception 'This staff member serves a restricted chamber';
  end if;

  if npc.required_permission is not null and not exists (
    select 1 from public.member_permissions
    where member_id = p_member_id
      and permission = npc.required_permission
      and granted = true
  ) then
    raise exception 'Permission required';
  end if;

  v_role := coalesce(npc.metadata->>'role','castle_staff');
  v_destination := nullif(npc.metadata->>'destination','');
  v_directions := nullif(npc.metadata->>'directions','');

  if p_interaction = 'talk' then
    v_message := npc.name || ' offers a respectful greeting.';
  elsif p_interaction = 'help' then
    v_message := npc.name || ' is ready to assist with duties appropriate to the role of ' ||
      replace(v_role,'_',' ') || '.';
  else
    if v_destination is null or v_directions is null then
      v_message := npc.name || ' can provide directions within the castle, but has no further route recorded.';
    else
      v_message := npc.name || ' can direct visitors to ' || v_destination || '. ' || v_directions;
    end if;
  end if;

  insert into public.world_interactions(member_id,npc_id,location,interaction,outcome)
  values (
    p_member_id,p_npc_id,p_location,p_interaction,
    jsonb_build_object(
      'message',v_message,
      'role',v_role,
      'destination',v_destination,
      'visitorRank',profile.rank,
      'visitorTitle',profile.title
    )
  );

  return jsonb_build_object(
    'message',v_message,
    'npcName',npc.name,
    'role',v_role,
    'location',p_location,
    'destination',v_destination,
    'directions',v_directions,
    'visitorRank',profile.rank,
    'visitorTitle',profile.title
  );
end;
$$;

revoke all on function public.resolve_castle_staff_interaction(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.resolve_castle_staff_interaction(uuid,text,uuid,text) to service_role;

commit;

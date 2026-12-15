-- Netherworld Castle: harden server-side household interactions.
-- Apply after 20261121_castle_only_refactor.sql and the 20261122 authority migrations.
-- This replaces the first-pass NPC rank/permission checks with the shared
-- castle authorization primitives, including permission expiry and revocation.

begin;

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
  member_active boolean;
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

  select exists (
    select 1 from public.members
    where id = p_member_id and status = 'active' and is_banned = false
  ) into member_active;
  if not member_active then
    raise exception 'Member not active';
  end if;

  select * into profile
  from public.member_world_profiles
  where member_id = p_member_id;
  if not found then
    raise exception 'Member profile not found';
  end if;

  select * into npc
  from public.world_npcs
  where id = p_npc_id
    and location = p_location
    and active = true
  for update;
  if not found then
    raise exception 'Castle staff member not found';
  end if;

  if not coalesce(p_interaction = any(npc.available_actions), false) then
    raise exception 'This staff member does not provide that service';
  end if;

  if npc.rank_requirement is not null
     and public.castle_rank_level(profile.rank) < public.castle_rank_level(npc.rank_requirement) then
    raise exception 'This staff member serves a restricted chamber';
  end if;

  if npc.required_permission is not null
     and not public.castle_has_permission(p_member_id, npc.required_permission) then
    raise exception 'Permission required';
  end if;

  v_role := coalesce(npc.metadata->>'role', 'castle_staff');
  v_destination := nullif(npc.metadata->>'destination', '');
  v_directions := nullif(npc.metadata->>'directions', '');

  if p_interaction = 'talk' then
    v_message := npc.name || ' offers a respectful greeting.';
  elsif p_interaction = 'help' then
    v_message := npc.name || ' is ready to assist with duties appropriate to the role of ' ||
      replace(v_role, '_', ' ') || '.';
  else
    if v_destination is null or v_directions is null then
      v_message := npc.name || ' can provide directions within the castle, but has no further route recorded.';
    else
      v_message := npc.name || ' can direct visitors to ' || v_destination || '. ' || v_directions;
    end if;
  end if;

  insert into public.world_interactions(member_id, npc_id, location, interaction, outcome)
  values (
    p_member_id, p_npc_id, p_location, p_interaction,
    jsonb_build_object(
      'message', v_message,
      'role', v_role,
      'destination', v_destination,
      'visitorRank', profile.rank,
      'visitorTitle', profile.title
    )
  );

  return jsonb_build_object(
    'message', v_message,
    'npcName', npc.name,
    'role', v_role,
    'location', p_location,
    'destination', v_destination,
    'directions', v_directions,
    'visitorRank', profile.rank,
    'visitorTitle', profile.title
  );
end;
$$;

revoke all on function public.resolve_castle_staff_interaction(uuid,text,uuid,text)
  from public, anon, authenticated;
grant execute on function public.resolve_castle_staff_interaction(uuid,text,uuid,text)
  to service_role;

commit;

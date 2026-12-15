-- NETHERWORLD CASTLE MASTER CONFIGURATION
-- Idempotent consolidation layer for the castle-only architecture.
-- Apply after the existing castle authority/staff/chamber migrations.
begin;

-- ---------------------------------------------------------------------------
-- 1. Canonical rank/title capacities.
-- Female and male capacities are separate records by design.
-- ---------------------------------------------------------------------------
update public.castle_rank_capacity set capacity=null, enabled=true where rank_code='Commoner' and title_gender in ('male','female','neutral');
update public.castle_rank_capacity set capacity=5000, enabled=true where rank_code='Baron' and title_gender in ('male','female');
update public.castle_rank_capacity set capacity=2500, enabled=true where rank_code='Viscount' and title_gender in ('male','female');
update public.castle_rank_capacity set capacity=1000, enabled=true where rank_code='Count' and title_gender in ('male','female');
update public.castle_rank_capacity set capacity=500, enabled=true where rank_code='Marquis' and title_gender in ('male','female');
update public.castle_rank_capacity set capacity=250, enabled=true where rank_code='Duke' and title_gender in ('male','female');
update public.castle_rank_capacity set capacity=100, enabled=true where rank_code='King' and title_gender in ('male','female');
update public.castle_rank_capacity set capacity=1, enabled=true where rank_code='Emperor' and title_gender='male';
update public.castle_rank_capacity set capacity=1, enabled=true where rank_code='Emperor' and title_gender='female';
update public.castle_rank_capacity set capacity=0, enabled=false where rank_code='Emperor' and title_gender='neutral';

insert into public.castle_rank_capacity(rank_code,title_gender,capacity,enabled)
values
 ('Commoner','male',null,true),('Commoner','female',null,true),('Commoner','neutral',null,true),
 ('Baron','male',5000,true),('Baron','female',5000,true),
 ('Viscount','male',2500,true),('Viscount','female',2500,true),
 ('Count','male',1000,true),('Count','female',1000,true),
 ('Marquis','male',500,true),('Marquis','female',500,true),
 ('Duke','male',250,true),('Duke','female',250,true),
 ('King','male',100,true),('King','female',100,true),
 ('Emperor','male',1,true),('Emperor','female',1,true),('Emperor','neutral',0,false)
on conflict(rank_code,title_gender) do update set capacity=excluded.capacity,enabled=excluded.enabled;

insert into public.castle_titles(title_code,rank_code,title_gender,display_title,enabled)
values
 ('commoner','Commoner','neutral','Commoner',true),
 ('baron','Baron','male','Baron',true),('baroness','Baron','female','Baroness',true),
 ('viscount','Viscount','male','Viscount',true),('viscountess','Viscount','female','Viscountess',true),
 ('count','Count','male','Count',true),('countess','Count','female','Countess',true),
 ('marquis','Marquis','male','Marquis',true),('marchioness','Marquis','female','Marchioness',true),
 ('duke','Duke','male','Duke',true),('duchess','Duke','female','Duchess',true),
 ('king','King','male','King',true),('queen','King','female','Queen',true),
 ('emperor','Emperor','male','Emperor',true),('empress','Emperor','female','Empress',true)
on conflict(title_code) do update set
 rank_code=excluded.rank_code,title_gender=excluded.title_gender,
 display_title=excluded.display_title,enabled=true;

-- If legacy data contains multiple Emperor title records, retain the configured
-- sovereign and safely move all others to King before the unique index is used.
do $$
declare
  sovereign_id uuid;
begin
  select sovereign_member_id into sovereign_id
  from public.castle_authority_config where id=1;

  if sovereign_id is not null then
    update public.member_world_profiles
    set rank='King',title='King',title_code='king',title_gender='male',floor_number=2,updated_at=now()
    where title_code='emperor' and member_id<>sovereign_id;
  else
    update public.member_world_profiles
    set rank='King',title='King',title_code='king',title_gender='male',floor_number=2,updated_at=now()
    where title_code='emperor';
  end if;
end $$;

-- Exactly one Emperor title identity. The Empress is a distinct title variant.
create unique index if not exists castle_one_male_emperor_idx
on public.member_world_profiles(title_code)
where title_code='emperor';

-- ---------------------------------------------------------------------------
-- 2. Personal Chambers of Souls are always Basement B1.
-- Rank floor is independent metadata.
-- ---------------------------------------------------------------------------
update public.castle_chambers
set floor_number=0,rank_requirement=null,updated_at=now()
where chamber_key like 'member:%';

-- ---------------------------------------------------------------------------
-- 3. Canonical castle locations and household roles.
-- The presentation gender is a role-pattern hint, not an access restriction.
-- All staff actions remain talk/help/navigate only.
-- ---------------------------------------------------------------------------
update public.world_npcs
set
  available_actions=array['talk','help','navigate']::text[],
  metadata=coalesce(metadata,'{}'::jsonb) ||
    case
      when name ilike '%Mara the Bone-Merchant%' then jsonb_build_object(
        'legacy_name','Mara the Bone-Merchant','role','senior_chambermaid',
        'presentation_gender','female','destination','First Floor Guest Chambers',
        'directions','Proceed through the Grand Hall and follow the lower-noble chamber passage.'
      )
      when name ilike '%Ashen Beggar%' then jsonb_build_object(
        'legacy_name','The Ashen Beggar','role','castle_guide',
        'presentation_gender','male','destination','Oracle Walkway',
        'directions','From the Grand Hall, take the left walkway toward the Oracle Wing.'
      )
      when name ilike '%Wailing Huntsman%' then jsonb_build_object(
        'legacy_name','The Wailing Huntsman','role','gate_guard',
        'presentation_gender','male','destination','Grand Hall',
        'directions','The Grand Hall lies directly beyond the Signet Portal.'
      )
      when name ilike '%Hollow Stag-Keeper%' then jsonb_build_object(
        'legacy_name','The Hollow Stag-Keeper','role','gallery_attendant',
        'presentation_gender','male','destination','Second Floor Gallery Wing',
        'directions','Take the main stair to the Second Floor; the Gallery Wing entrance is ahead.'
      )
      when name ilike '%Veiled Acolyte%' then jsonb_build_object(
        'legacy_name','The Veiled Acolyte','role','imperial_attendant',
        'presentation_gender','female','destination','Imperial Sanctum',
        'directions','The Imperial Sanctum is on the restricted Third Floor and requires imperial access.'
      )
      when name ilike '%Keeper of Ashes%' then jsonb_build_object(
        'legacy_name','The Keeper of Ashes','role','archive_attendant',
        'presentation_gender','male','destination','Hall of Fame',
        'directions','Proceed to the Second Floor Gallery Wing and follow the gold-marked corridor.'
      )
      else jsonb_build_object(
        'role',coalesce(metadata->>'role','castle_staff'),
        'presentation_gender',coalesce(metadata->>'presentation_gender','neutral')
      )
    end
where active=true;

-- Explicitly prevent the household registry from becoming an RPG interaction
-- catalog, even if legacy rows contain old action names.
update public.world_npcs
set available_actions=array['talk','help','navigate']::text[]
where active=true;

-- ---------------------------------------------------------------------------
-- 4. Default atmosphere is presentation-only.
-- ---------------------------------------------------------------------------
update public.realm_config
set special_effects=coalesce(special_effects,'{}'::jsonb) || jsonb_build_object('castleAtmosphere','WATCHFUL'),updated_at=now()
where id=1;

commit;

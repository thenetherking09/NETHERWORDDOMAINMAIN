-- Assertions run after database/netherworld_castle_completion.sql.
do $$
begin
  if (select count(*) from public.world_locations) <> 75 then
    raise exception 'Expected 75 canonical world locations.';
  end if;
  if (select count(*) from public.world_connections) <> 74 then
    raise exception 'Expected 74 canonical world connections.';
  end if;
  if (select count(*) from public.gallery_corridors) <> 10 then
    raise exception 'Gallery Wing must contain exactly ten corridors.';
  end if;
  if (
    with recursive reachable(location_id) as (
      select 'FIRST_GRAND_HALL'::text
      union
      select case
        when wc.from_location_id = r.location_id then wc.to_location_id
        else wc.from_location_id
      end
      from reachable r
      join public.world_connections wc
        on wc.is_active = true
       and (
         wc.from_location_id = r.location_id
         or (wc.two_way = true and wc.to_location_id = r.location_id)
       )
    )
    select count(*) from reachable where location_id not like 'ENTRANCE_%'
  ) <> 69 then
    raise exception 'All interior castle locations must be reachable from the Grand Hall.';
  end if;
  if (select floor_code from public.nobility_ranks where rank_code = 'king') <> 'SECOND'
    or (select floor_code from public.nobility_ranks where rank_code = 'emperor') <> 'THIRD' then
    raise exception 'King and Emperor floor allocation is incorrect.';
  end if;
  if (select capacity from public.rank_capacities where rank_code = 'emperor' and title_gender = 'male') <> 1 then
    raise exception 'The Emperor capacity must remain permanently one.';
  end if;
  if exists (select 1 from public.authority_assignments where authority_code = 'SOVEREIGN') then
    raise exception 'A sovereign must never be auto-created by schema installation.';
  end if;
  if exists (select 1 from public.member_titles where rank_code = 'emperor' and is_current) then
    raise exception 'An Emperor title must never be auto-assigned by schema installation.';
  end if;
  if (select rank_challenge_mode from public.realm_settings where singleton) <> 'OFF' then
    raise exception 'Rank challenge mode must default to OFF.';
  end if;
  if (select global_audio_enabled from public.atmosphere_settings where singleton) is distinct from false then
    raise exception 'Global ambient audio must default to disabled.';
  end if;

  if (select public from storage.buckets where id = 'castle-media') is distinct from false then
    raise exception 'Castle media storage must remain a private bucket.';
  end if;
  if (select file_size_limit from storage.buckets where id = 'castle-media') <> 52428800 then
    raise exception 'Castle media upload limit must be 50 MB.';
  end if;
  if (select count(*) from public.community_spaces where status = 'ACTIVE') <> 2 then
    raise exception 'The Community Hall and Envoy notice spaces must be seeded.';
  end if;
  if (select count(*) from public.npc_definitions where active) <> 10 then
    raise exception 'The initial household and guard residents must be seeded.';
  end if;
  if (select enabled from public.oracle_configuration where singleton) is distinct from true then
    raise exception 'The reflective Oracle should be available by default.';
  end if;
  if (select count(*) from public.member_permissions) <> 0 then
    raise exception 'Schema installation must not auto-delegate administrative permissions.';
  end if;
  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and indexname = 'member_titles_one_emperor_uidx'
      and indexdef like '%title_gender%'
  ) then
    raise exception 'The imperial title uniqueness index must distinguish Emperor and Empress variants.';
  end if;
  if has_function_privilege('anon', 'public.can_manage_gallery_media()', 'EXECUTE')
    or has_function_privilege('anon', 'public.grant_member_title(uuid,text,text,text,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.configure_rank_capacity(text,text,text,integer,boolean)', 'EXECUTE')
    or has_function_privilege('anon', 'public.set_member_permission(uuid,text,boolean,text,timestamp with time zone)', 'EXECUTE')
    or has_function_privilege('anon', 'public.set_rank_challenge_mode(text)', 'EXECUTE') then
    raise exception 'Sovereign appointment and permission functions must not be callable by anonymous users.';
  end if;
  if not has_function_privilege('authenticated', 'public.can_manage_gallery_media()', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.grant_member_title(uuid,text,text,text,text)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.set_member_permission(uuid,text,boolean,text,timestamp with time zone)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.set_rank_challenge_mode(text)', 'EXECUTE') then
    raise exception 'Authenticated callers must be able to invoke sovereign-checked procedures.';
  end if;
  if has_function_privilege('anon', 'public.bootstrap_sovereign(uuid)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.bootstrap_sovereign(uuid)', 'EXECUTE') then
    raise exception 'The sovereign bootstrap function must not be callable by public or authenticated roles.';
  end if;
  if not has_function_privilege('service_role', 'public.bootstrap_sovereign(uuid)', 'EXECUTE') then
    raise exception 'The server-only service role must be able to execute the bootstrap function.';
  end if;
  if not has_function_privilege('authenticated', 'public.can_access_chamber(uuid)', 'EXECUTE')
    or has_function_privilege('anon', 'public.can_access_chamber(uuid)', 'EXECUTE') then
    raise exception 'The chamber access decision must be available only to authenticated members.';
  end if;
end;
$$;

insert into auth.users(id,email,raw_user_meta_data)
values
  ('00000000-0000-4000-8000-000000000001','first@example.test','{"display_name":"First Member"}'::jsonb),
  ('00000000-0000-4000-8000-000000000002','second@example.test','{"display_name":"Second Member"}'::jsonb);

update public.profiles
set account_status = 'SUSPENDED'
where id = '00000000-0000-4000-8000-000000000002';

do $block$
begin
  if (select count(*) from public.profiles) <> 2 then
    raise exception 'Auth user trigger did not create both member profiles.';
  end if;
  if (select count(*) from public.member_titles where rank_code = 'commoner' and is_current) <> 2 then
    raise exception 'New members must receive only the Commoner title.';
  end if;
  if (select count(*) from public.member_chambers) <> 2 then
    raise exception 'Each new member must receive one personal chamber.';
  end if;
  if (select count(*) from public.member_preferences) <> 2 then
    raise exception 'Each new member must receive preference settings.';
  end if;
end;
$block$;

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);

do $$
begin
  if (select count(*) from public.profiles) <> 1 then
    raise exception 'RLS exposed another member private profile.';
  end if;
  if (select count(*) from public.member_chambers) <> 2 then
    raise exception 'Discoverable locked chamber metadata should be visible to authenticated members.';
  end if;
  if not exists (
    select 1 from public.member_chambers mc
    where mc.owner_id = '00000000-0000-4000-8000-000000000001'
      and public.can_access_chamber(mc.id)
  ) then
    raise exception 'A member must retain access to their own chamber.';
  end if;
  if exists (
    select 1 from public.member_chambers mc
    where mc.owner_id = '00000000-0000-4000-8000-000000000002'
      and public.can_access_chamber(mc.id)
  ) then
    raise exception 'Discoverable locked chamber metadata must not grant chamber entry.';
  end if;
  if exists (select 1 from public.authority_assignments) then
    raise exception 'A new member unexpectedly received authority.';
  end if;
end;
$$;

reset role;

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);

do $$
begin
  if (select count(*) from public.profiles) <> 1 then
    raise exception 'A suspended member must still be able to inspect their own profile.';
  end if;
  if (select count(*) from public.world_locations) <> 0 then
    raise exception 'A suspended member must not access authenticated castle data.';
  end if;
  if (select count(*) from public.member_chambers) <> 0 then
    raise exception 'A suspended member must not access discoverable chamber metadata.';
  end if;
end;
$$;

reset role;


-- Bootstrap is the only route to the permanent Emperor title.
update public.profiles
set account_status = 'ACTIVE'
where id = '00000000-0000-4000-8000-000000000002';

select set_config('request.jwt.claim.role', 'service_role', false);
set role service_role;
select public.bootstrap_sovereign('00000000-0000-4000-8000-000000000001');
reset role;

select set_config('request.jwt.claim.role', 'authenticated', false);
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);

do $sovereign_tests$
begin
  if not private.is_sovereign() then
    raise exception 'The bootstrapped founder must hold sovereign authority.';
  end if;

  perform public.set_rank_challenge_mode('APPROVAL_REQUIRED');
  perform public.configure_rank_capacity('emperor','female','LIMITED',1,true);
  perform public.grant_member_title(
    '00000000-0000-4000-8000-000000000002',
    'emperor','empress','female','Independent Empress appointment test'
  );
  perform public.set_member_permission(
    '00000000-0000-4000-8000-000000000002',
    'ADMIN_GALLERY',true,'Gallery administration test',null
  );
  perform public.set_member_account_status(
    '00000000-0000-4000-8000-000000000002','SUSPENDED','Test suspension'
  );
  perform public.set_member_account_status(
    '00000000-0000-4000-8000-000000000002','ACTIVE','Test reactivation'
  );

  begin
    perform public.grant_member_title(
      '00000000-0000-4000-8000-000000000002',
      'emperor','emperor','male','This must never be promotable'
    );
    raise exception 'The Emperor title was incorrectly grantable through promotion.';
  exception when sqlstate 'P0001' then
    null;
  end;

  begin
    perform public.configure_rank_capacity('emperor','female','LIMITED',0,true);
    raise exception 'The Empress capacity was incorrectly reduced below its current holder count.';
  exception when sqlstate 'P0001' then
    null;
  end;

  begin
    update public.member_titles
    set is_current = false
    where member_id = '00000000-0000-4000-8000-000000000001'
      and rank_code = 'emperor' and title_gender = 'male';
    raise exception 'The permanent Emperor title was incorrectly revocable.';
  exception when insufficient_privilege then
    null;
  end;

  begin
    update public.profiles
    set account_status = 'BANNED'
    where id = '00000000-0000-4000-8000-000000000001';
    raise exception 'The permanent Emperor account was incorrectly suspendable.';
  exception when insufficient_privilege then
    null;
  end;
end;
$sovereign_tests$;

reset role;

do $post_sovereign_assertions$
begin
  if (select count(*) from public.member_titles where rank_code = 'emperor' and title_gender = 'male' and is_current) <> 1 then
    raise exception 'There must be exactly one permanent Emperor.';
  end if;
  if (select count(*) from public.member_titles where rank_code = 'emperor' and title_gender = 'female' and title_code = 'empress' and is_current) <> 1 then
    raise exception 'The Empress appointment must be independent from the Emperor title.';
  end if;
  if (select count(*) from public.authority_assignments where authority_code = 'SOVEREIGN' and revoked_at is null) <> 1 then
    raise exception 'The Empress appointment or delegated permissions must not create another sovereign.';
  end if;
  if (select rank_challenge_mode from public.realm_settings where singleton) <> 'APPROVAL_REQUIRED' then
    raise exception 'The Emperor rank challenge setting was not persisted.';
  end if;
  if (select count(*) from public.member_permissions where member_id = '00000000-0000-4000-8000-000000000002' and permission_code = 'ADMIN_GALLERY' and granted and revoked_at is null) <> 1 then
    raise exception 'The Emperor permission delegation was not persisted.';
  end if;
  if (select count(*) from public.audit_logs where target_member_id = '00000000-0000-4000-8000-000000000002' and action_code = 'ACCOUNT_STATUS_CHANGED') <> 2 then
    raise exception 'Account status changes must create audit records.';
  end if;
end;
$post_sovereign_assertions$;

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);

do $empress_separation_tests$
begin
  if private.is_sovereign() then
    raise exception 'The Empress title must not inherit sovereign authority.';
  end if;

  begin
    perform public.set_rank_challenge_mode('AUTOMATIC');
    raise exception 'A non-sovereign member changed rank challenge mode.';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.set_member_permission(
      '00000000-0000-4000-8000-000000000001',
      'ADMIN_USERS',true,'Unauthorized delegation',null
    );
    raise exception 'A non-sovereign member delegated administrative permission.';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.grant_member_title(
      '00000000-0000-4000-8000-000000000001',
      'king','king','male','Unauthorized appointment'
    );
    raise exception 'A non-sovereign member granted a title.';
  exception when insufficient_privilege then
    null;
  end;
end;
$empress_separation_tests$;


-- Publishing an exhibit must also publish its private Storage asset; archiving
-- its final public exhibit must make that asset private again.
select set_config('request.jwt.claim.role', 'service_role', false);
set role service_role;

insert into public.media_assets (
  id, owner_id, storage_bucket, storage_path, media_type,
  visibility_state, processing_state, metadata
)
values (
  '00000000-0000-4000-8000-000000000101',
  null,
  'castle-media',
  'legacy/test/gallery-visibility.jpg',
  'IMAGE',
  'PRIVATE',
  'READY',
  '{}'::jsonb
)
on conflict (id) do nothing;

insert into public.gallery_items (
  id, corridor_id, media_asset_id, title, visibility_state, display_order, created_by
)
values (
  '00000000-0000-4000-8000-000000000102',
  'SECOND_GALLERY_OTM',
  '00000000-0000-4000-8000-000000000101',
  'Gallery visibility test exhibit',
  'ARCHIVED',
  999999,
  null
)
on conflict (id) do nothing;

reset role;
select set_config('request.jwt.claim.role', 'authenticated', false);
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);

select public.set_gallery_item_visibility(
  '00000000-0000-4000-8000-000000000102',
  'PUBLIC'
);

do $gallery_publish_assertions$
begin
  if (select visibility_state from public.gallery_items
      where id = '00000000-0000-4000-8000-000000000102') <> 'PUBLIC' then
    raise exception 'The gallery exhibit was not published.';
  end if;
  if (select visibility_state from public.media_assets
      where id = '00000000-0000-4000-8000-000000000101') <> 'PUBLIC' then
    raise exception 'Publishing an exhibit must publish its media asset for authorized public viewing.';
  end if;
end;
$gallery_publish_assertions$;

select public.set_gallery_item_visibility(
  '00000000-0000-4000-8000-000000000102',
  'ARCHIVED'
);

do $gallery_archive_assertions$
begin
  if (select visibility_state from public.media_assets
      where id = '00000000-0000-4000-8000-000000000101') <> 'PRIVATE' then
    raise exception 'Archiving the final public exhibit must make its media asset private.';
  end if;
end;
$gallery_archive_assertions$;

reset role;
reset role;

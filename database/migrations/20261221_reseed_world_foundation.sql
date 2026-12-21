-- Restore the canonical non-member world foundation after a clean data reset.
-- Idempotent seed operations only; does not create members or grant sovereign authority.

begin;

insert into public.realm_settings(singleton, rank_challenge_mode)
values (true, 'OFF')
on conflict (singleton) do nothing;

-- STATIC SEED DATA
-- ---------------------------------------------------------------------------

insert into public.world_floors(floor_code, display_name, floor_order, description)
values
  ('ENTRANCE','The Outer Gate',0,'The only exterior-facing threshold of the castle.'),
  ('BASEMENT','The Chamber of Souls',1,'Private member identity, personal archive and chamber level.'),
  ('FIRST','The Grand Hall',2,'Public reception, lower nobility, Oracle and community spaces.'),
  ('SECOND','The Gallery Wing',3,'The ten galleries and upper nobility chambers.'),
  ('THIRD','The Imperial Sanctum',4,'The sovereign level and restricted administration.')
on conflict (floor_code) do update set
  display_name=excluded.display_name,
  floor_order=excluded.floor_order,
  description=excluded.description;

insert into public.nobility_ranks
(rank_code,hierarchy_order,masculine_title,feminine_title,floor_code,is_sovereign_rank)
values
  ('emperor',1,'Emperor','Empress','THIRD',true),
  ('king',2,'King','Queen','SECOND',false),
  ('duke',3,'Duke','Duchess','SECOND',false),
  ('marquis',4,'Marquis','Marchioness','SECOND',false),
  ('count',5,'Count','Countess','FIRST',false),
  ('viscount',6,'Viscount','Viscountess','FIRST',false),
  ('baron',7,'Baron','Baroness','FIRST',false),
  ('commoner',8,'Commoner','Commoner','FIRST',false)
on conflict (rank_code) do update set
  hierarchy_order=excluded.hierarchy_order,
  masculine_title=excluded.masculine_title,
  feminine_title=excluded.feminine_title,
  floor_code=excluded.floor_code,
  is_sovereign_rank=excluded.is_sovereign_rank;

insert into public.nobility_titles(title_code,rank_code,title_gender,display_title)
values
  ('emperor','emperor','male','Emperor'),('empress','emperor','female','Empress'),
  ('king','king','male','King'),('queen','king','female','Queen'),
  ('duke','duke','male','Duke'),('duchess','duke','female','Duchess'),
  ('marquis','marquis','male','Marquis'),('marchioness','marquis','female','Marchioness'),
  ('count','count','male','Count'),('countess','count','female','Countess'),
  ('viscount','viscount','male','Viscount'),('viscountess','viscount','female','Viscountess'),
  ('baron','baron','male','Baron'),('baroness','baron','female','Baroness'),
  ('commoner','commoner','neutral','Commoner'),
  ('commoner_male','commoner','male','Commoner'),
  ('commoner_female','commoner','female','Commoner')
on conflict (title_code) do update set
  rank_code=excluded.rank_code,
  title_gender=excluded.title_gender,
  display_title=excluded.display_title;

insert into public.rank_capacities(rank_code,title_gender,capacity_mode,capacity,enabled)
values
  ('emperor','male','LIMITED',1,true),
  ('king','male','LIMITED',100,true),
  ('duke','male','LIMITED',250,true),
  ('marquis','male','LIMITED',500,true),
  ('count','male','LIMITED',1000,true),
  ('viscount','male','LIMITED',2500,true),
  ('baron','male','LIMITED',5000,true),
  ('commoner','male','UNLIMITED',null,true),
  ('emperor','female','LIMITED',1,true),
  ('king','female','LIMITED',100,true),
  ('duke','female','LIMITED',250,true),
  ('marquis','female','LIMITED',500,true),
  ('count','female','LIMITED',1000,true),
  ('viscount','female','LIMITED',2500,true),
  ('baron','female','LIMITED',5000,true),
  ('commoner','female','UNLIMITED',null,true),
  ('emperor','neutral','LIMITED',1,true),
  ('king','neutral','LIMITED',100,true),
  ('duke','neutral','LIMITED',250,true),
  ('marquis','neutral','LIMITED',500,true),
  ('count','neutral','LIMITED',1000,true),
  ('viscount','neutral','LIMITED',2500,true),
  ('baron','neutral','LIMITED',5000,true),
  ('commoner','neutral','UNLIMITED',null,true)
on conflict (rank_code,title_gender) do nothing;

insert into public.permission_catalog(permission_code,description,permission_group)
values
  ('ADMIN_USERS','Manage member accounts and profiles.','ADMINISTRATION'),
  ('ADMIN_GALLERY','Manage Gallery Wing content and collections.','ADMINISTRATION'),
  ('ADMIN_ORACLE','Manage Oracle settings and records.','ADMINISTRATION'),
  ('ADMIN_COMMUNITY','Manage community spaces and membership.','ADMINISTRATION'),
  ('ADMIN_CHAMBERS','Manage chamber access and chamber configuration.','ADMINISTRATION'),
  ('ADMIN_BROADCAST','Manage announcements and broadcasts.','ADMINISTRATION'),
  ('ADMIN_STATISTICS','View statistics and reporting.','ADMINISTRATION'),
  ('ADMIN_MODERATION','Review and moderate member activity.','ADMINISTRATION'),
  ('ADMIN_SYSTEM','Manage world configuration and system settings.','ADMINISTRATION')
on conflict (permission_code) do update set
  description=excluded.description,
  permission_group=excluded.permission_group;

insert into public.world_locations
(location_id,display_name,floor_code,access_class,location_kind)
values
('ENTRANCE_GATE','Dark Castle Gate','ENTRANCE','PUBLIC','threshold'),
('ENTRANCE_GATEHOUSE','Gatehouse','ENTRANCE','PUBLIC','hall'),
('ENTRANCE_SIGNET_PORTAL','Signet Portal','ENTRANCE','PUBLIC','threshold'),
('ENTRANCE_ENTRY_PORTAL','Realm Entry Portal','ENTRANCE','AUTHENTICATED','threshold'),
('ENTRANCE_GUEST_INFO','Guest Information','ENTRANCE','PUBLIC','hall'),
('ENTRANCE_ACCESS_GUIDANCE','Access Guidance','ENTRANCE','PUBLIC','hall'),
('BASEMENT_STAIR_LANDING','Basement Stair Landing','BASEMENT','AUTHENTICATED','corridor'),
('BASEMENT_MAIN_CORRIDOR','Chamber Corridor','BASEMENT','AUTHENTICATED','corridor'),
('BASEMENT_CHAMBER_OF_SOULS','Chamber of Souls','BASEMENT','OWNER','chamber'),
('BASEMENT_PERSONAL_ARCHIVE','Personal Archive','BASEMENT','OWNER','chamber'),
('BASEMENT_COLLECTION_CHAMBER','Collection Chamber','BASEMENT','OWNER','chamber'),
('BASEMENT_CHRONICLE_ROOM','Chronicle Room','BASEMENT','OWNER','chamber'),
('BASEMENT_CONNECTION_CHAMBER','Connection Chamber','BASEMENT','OWNER','chamber'),
('BASEMENT_PREFERENCE_ROOM','Preference Room','BASEMENT','OWNER','chamber'),
('BASEMENT_SECURITY_CHAMBER','Security Chamber','BASEMENT','OWNER','chamber'),
('FIRST_STAIR_LANDING','First Floor Stair Landing','FIRST','AUTHENTICATED','corridor'),
('FIRST_GRAND_HALL','Grand Hall','FIRST','AUTHENTICATED','hall'),
('FIRST_GUEST_HALL','Guest Hall','FIRST','PUBLIC','hall'),
('FIRST_CENTRAL_CORRIDOR','Central Corridor','FIRST','AUTHENTICATED','corridor'),
('FIRST_ROYAL_REGISTRY','Royal Registry','FIRST','PUBLIC','hall'),
('FIRST_ANNOUNCEMENT_HALL','Announcement Hall','FIRST','PUBLIC','hall'),
('FIRST_ORACLE_WALKWAY','Oracle Walkway','FIRST','AUTHENTICATED','corridor'),
('FIRST_ORACLE_CHAMBER','Oracle Chamber','FIRST','AUTHENTICATED','chamber'),
('FIRST_ORACLE_ARCHIVE','Oracle Archive','FIRST','PERMISSION','chamber'),
('FIRST_ENVOY_WALKWAY','Envoy Walkway','FIRST','AUTHENTICATED','corridor'),
('FIRST_ENVOY_RECEPTION','Envoy Reception','FIRST','AUTHENTICATED','hall'),
('FIRST_ENVOY_NOTICE_ROOM','Envoy Notice Room','FIRST','AUTHENTICATED','hall'),
('FIRST_COMMUNITY_HALL','Community Hall','FIRST','AUTHENTICATED','hall'),
('FIRST_COMMONS_CHAMBERS','Commons Chambers','FIRST','RANK_POLICY','chamber'),
('FIRST_BARON_CHAMBERS','Baron Chambers','FIRST','RANK_POLICY','chamber'),
('FIRST_VISCOUNT_CHAMBERS','Viscount Chambers','FIRST','RANK_POLICY','chamber'),
('FIRST_COUNT_CHAMBERS','Count Chambers','FIRST','RANK_POLICY','chamber'),
('SECOND_STAIR_LANDING','Second Floor Stair Landing','SECOND','AUTHENTICATED','corridor'),
('SECOND_CENTRAL_CORRIDOR','Second Floor Central Corridor','SECOND','AUTHENTICATED','corridor'),
('SECOND_GALLERY_ENTRANCE','Gallery Entrance','SECOND','AUTHENTICATED','threshold'),
('SECOND_GALLERY_CONCOURSE','Gallery Concourse','SECOND','AUTHENTICATED','corridor'),
('SECOND_NOBLE_CORRIDOR','Noble Corridor','SECOND','AUTHENTICATED','corridor'),
('SECOND_GALLERY_OTM','OTM Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_OTN','OTN Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_CLEAVE','CLEAVE Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_TAPE','TAPE Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_STUFF','STUFF Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_MIX','MIX Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_HANDGAG','HANDGAG Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_BLINDFOLD','BLINDFOLD Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_OTHER','OTHER Gallery','SECOND','AUTHENTICATED','gallery'),
('SECOND_GALLERY_HALL_OF_FAME','Hall of Fame','SECOND','AUTHENTICATED','gallery'),
('SECOND_MARQUIS_CHAMBERS','Marquisate Chambers','SECOND','RANK_POLICY','chamber'),
('SECOND_DUCAL_CHAMBERS','Ducal Chambers','SECOND','RANK_POLICY','chamber'),
('SECOND_ROYAL_CHAMBERS','Royal Chambers','SECOND','RANK_POLICY','chamber'),
('THIRD_STAIR_LANDING','Third Floor Stair Landing','THIRD','PERMISSION','corridor'),
('THIRD_IMPERIAL_ANTECHAMBER','Imperial Antechamber','THIRD','PERMISSION','hall'),
('THIRD_IMPERIAL_SANCTUM','Imperial Sanctum','THIRD','SOVEREIGN','chamber'),
('THIRD_IMPERIAL_CORRIDOR','Imperial Corridor','THIRD','PERMISSION','corridor'),
('THIRD_IMPERIAL_COUNCIL','Imperial Council','THIRD','SOVEREIGN','hall'),
('THIRD_IMPERIAL_CHAMBER','Imperial Chamber','THIRD','SOVEREIGN','chamber'),
('THIRD_EMPRESS_CHAMBER','Empress Chamber','THIRD','RANK_POLICY','chamber'),
('THIRD_DECREES','Decree Chamber','THIRD','PERMISSION','office'),
('THIRD_REALM_CONTROL','Realm Control','THIRD','PERMISSION','office'),
('THIRD_USER_REGISTRY','User Registry Office','THIRD','PERMISSION','office'),
('THIRD_NOBILITY_OFFICE','Nobility Office','THIRD','PERMISSION','office'),
('THIRD_CHAMBER_OFFICE','Chamber Office','THIRD','PERMISSION','office'),
('THIRD_GALLERY_OFFICE','Gallery Office','THIRD','PERMISSION','office'),
('THIRD_ORACLE_OFFICE','Oracle Office','THIRD','PERMISSION','office'),
('THIRD_COMMUNITY_OFFICE','Community Office','THIRD','PERMISSION','office'),
('THIRD_BROADCAST_OFFICE','Broadcast Office','THIRD','PERMISSION','office'),
('THIRD_STATISTICS_OFFICE','Statistics Office','THIRD','PERMISSION','office'),
('THIRD_SECURITY_OFFICE','Security Office','THIRD','PERMISSION','office'),
('THIRD_SYSTEM_ATELIER','System Atelier','THIRD','PERMISSION','office'),
('THIRD_REALM_CONTROL_CONSOLE','Realm Control Console','THIRD','PERMISSION','office'),
('THIRD_NOBILITY_CAPACITY_ROOM','Nobility Capacity Room','THIRD','PERMISSION','office'),
('THIRD_NOBILITY_APPOINTMENT_ROOM','Nobility Appointment Room','THIRD','PERMISSION','office'),
('THIRD_MODERATION_REVIEW_ROOM','Moderation Review Room','THIRD','PERMISSION','office'),
('THIRD_AUDIT_ARCHIVE','Audit Archive','THIRD','PERMISSION','office'),
('THIRD_ATMOSPHERE_CONTROL','Atmosphere Control','THIRD','PERMISSION','office')
on conflict (location_id) do update set
  display_name=excluded.display_name,
  floor_code=excluded.floor_code,
  access_class=excluded.access_class,
  location_kind=excluded.location_kind;

insert into public.world_doors(door_id,presentation_state)
values
('DOOR_OUTER_GATE','CLOSED'),
('DOOR_SIGNET_THRESHOLD','CLOSED'),
('DOOR_REALM_ENTRY','CLOSED'),
('DOOR_GUEST_INFO','CLOSED'),
('DOOR_ACCESS_GUIDANCE','CLOSED'),
('DOOR_GRAND_HALL','CLOSED'),
('DOOR_GUEST_HALL','CLOSED'),
('DOOR_FIRST_CENTRAL','CLOSED'),
('DOOR_REGISTRY','CLOSED'),
('DOOR_ANNOUNCEMENTS','CLOSED'),
('DOOR_ORACLE_WALKWAY','CLOSED'),
('DOOR_ORACLE_CHAMBER','CLOSED'),
('DOOR_ORACLE_ARCHIVE','CLOSED'),
('DOOR_ENVOY_WALKWAY','CLOSED'),
('DOOR_ENVOY_RECEPTION','CLOSED'),
('DOOR_ENVOY_NOTICES','CLOSED'),
('DOOR_COMMUNITY_HALL','CLOSED'),
('DOOR_COMMONS','CLOSED'),
('DOOR_BARON','CLOSED'),
('DOOR_VISCOUNT','CLOSED'),
('DOOR_COUNT','CLOSED'),
('DOOR_BASEMENT_STAIR','CLOSED'),
('DOOR_BASEMENT_CORRIDOR','CLOSED'),
('DOOR_CHAMBER_OF_SOULS','CLOSED'),
('DOOR_PERSONAL_ARCHIVE','CLOSED'),
('DOOR_COLLECTIONS','CLOSED'),
('DOOR_CHRONICLE','CLOSED'),
('DOOR_CONNECTIONS','CLOSED'),
('DOOR_PREFERENCES','CLOSED'),
('DOOR_PERSONAL_SECURITY','CLOSED'),
('DOOR_SECOND_FLOOR_STAIR','CLOSED'),
('DOOR_SECOND_CENTRAL','CLOSED'),
('DOOR_GALLERY_WING','CLOSED'),
('DOOR_GALLERY_CONCOURSE','CLOSED'),
('DOOR_NOBLE_CORRIDOR','CLOSED'),
('DOOR_MARQUIS','CLOSED'),
('DOOR_DUCAL','CLOSED'),
('DOOR_ROYAL','CLOSED'),
('DOOR_IMPERIAL_STAIR','CLOSED'),
('DOOR_IMPERIAL_ANTECHAMBER','CLOSED'),
('DOOR_IMPERIAL_SANCTUM','CLOSED'),
('DOOR_IMPERIAL_COUNCIL','CLOSED'),
('DOOR_IMPERIAL_CHAMBER','CLOSED'),
('DOOR_EMPRESS_CHAMBER','CLOSED'),
('DOOR_DECREES','CLOSED'),
('DOOR_REALM_CONTROL','CLOSED'),
('DOOR_USER_REGISTRY','CLOSED'),
('DOOR_NOBILITY_OFFICE','CLOSED'),
('DOOR_CHAMBER_OFFICE','CLOSED'),
('DOOR_GALLERY_OFFICE','CLOSED'),
('DOOR_ORACLE_OFFICE','CLOSED'),
('DOOR_COMMUNITY_OFFICE','CLOSED'),
('DOOR_BROADCAST_OFFICE','CLOSED'),
('DOOR_STATISTICS_OFFICE','CLOSED'),
('DOOR_SECURITY_OFFICE','CLOSED'),
('DOOR_SYSTEM_ATELIER','CLOSED'),
('DOOR_FIRST_STAIR','CLOSED'),
('DOOR_GALLERY_OTM','CLOSED'),
('DOOR_GALLERY_OTN','CLOSED'),
('DOOR_GALLERY_CLEAVE','CLOSED'),
('DOOR_GALLERY_TAPE','CLOSED'),
('DOOR_GALLERY_STUFF','CLOSED'),
('DOOR_GALLERY_MIX','CLOSED'),
('DOOR_GALLERY_HANDGAG','CLOSED'),
('DOOR_GALLERY_BLINDFOLD','CLOSED'),
('DOOR_GALLERY_OTHER','CLOSED'),
('DOOR_GALLERY_HALL_OF_FAME','CLOSED'),
('DOOR_IMPERIAL_CORRIDOR','CLOSED'),
('DOOR_REALM_CONTROL_CONSOLE','CLOSED'),
('DOOR_NOBILITY_CAPACITY','CLOSED'),
('DOOR_NOBILITY_APPOINTMENT','CLOSED'),
('DOOR_MODERATION_REVIEW','CLOSED'),
('DOOR_AUDIT_ARCHIVE','CLOSED'),
('DOOR_ATMOSPHERE_CONTROL','CLOSED')
on conflict (door_id) do nothing;

insert into public.world_connections
(connection_id,from_location_id,to_location_id,door_id,movement_kind,transition_mode,two_way)
values
('GATE_TO_GATEHOUSE','ENTRANCE_GATE','ENTRANCE_GATEHOUSE','DOOR_OUTER_GATE','DOOR','CINEMATIC',true),
('GATEHOUSE_TO_SIGNET','ENTRANCE_GATEHOUSE','ENTRANCE_SIGNET_PORTAL','DOOR_SIGNET_THRESHOLD','WALK','BOTH',true),
('SIGNET_TO_ENTRY','ENTRANCE_SIGNET_PORTAL','ENTRANCE_ENTRY_PORTAL','DOOR_REALM_ENTRY','DOOR','CINEMATIC',false),
('GATEHOUSE_TO_GUEST_INFO','ENTRANCE_GATEHOUSE','ENTRANCE_GUEST_INFO','DOOR_GUEST_INFO','DOOR','BOTH',true),
('GATEHOUSE_TO_GUIDANCE','ENTRANCE_GATEHOUSE','ENTRANCE_ACCESS_GUIDANCE','DOOR_ACCESS_GUIDANCE','DOOR','BOTH',true),
('ENTRY_TO_GRAND_HALL','ENTRANCE_ENTRY_PORTAL','FIRST_GRAND_HALL','DOOR_GRAND_HALL','DOOR','CINEMATIC',false),
('GRAND_TO_GUEST_HALL','FIRST_GRAND_HALL','FIRST_GUEST_HALL','DOOR_GUEST_HALL','WALK','BOTH',true),
('GRAND_TO_CENTRAL','FIRST_GRAND_HALL','FIRST_CENTRAL_CORRIDOR','DOOR_FIRST_CENTRAL','WALK','BOTH',true),
('GRAND_TO_REGISTRY','FIRST_GRAND_HALL','FIRST_ROYAL_REGISTRY','DOOR_REGISTRY','DOOR','BOTH',true),
('GRAND_TO_ANNOUNCEMENTS','FIRST_GRAND_HALL','FIRST_ANNOUNCEMENT_HALL','DOOR_ANNOUNCEMENTS','DOOR','BOTH',true),
('CENTRAL_TO_ORACLE','FIRST_CENTRAL_CORRIDOR','FIRST_ORACLE_WALKWAY','DOOR_ORACLE_WALKWAY','WALK','BOTH',true),
('ORACLE_TO_CHAMBER','FIRST_ORACLE_WALKWAY','FIRST_ORACLE_CHAMBER','DOOR_ORACLE_CHAMBER','DOOR','BOTH',true),
('ORACLE_TO_ARCHIVE','FIRST_ORACLE_CHAMBER','FIRST_ORACLE_ARCHIVE','DOOR_ORACLE_ARCHIVE','DOOR','BOTH',true),
('CENTRAL_TO_ENVOY','FIRST_CENTRAL_CORRIDOR','FIRST_ENVOY_WALKWAY','DOOR_ENVOY_WALKWAY','WALK','BOTH',true),
('ENVOY_TO_RECEPTION','FIRST_ENVOY_WALKWAY','FIRST_ENVOY_RECEPTION','DOOR_ENVOY_RECEPTION','DOOR','BOTH',true),
('ENVOY_TO_NOTICES','FIRST_ENVOY_WALKWAY','FIRST_ENVOY_NOTICE_ROOM','DOOR_ENVOY_NOTICES','DOOR','BOTH',true),
('CENTRAL_TO_COMMUNITY','FIRST_CENTRAL_CORRIDOR','FIRST_COMMUNITY_HALL','DOOR_COMMUNITY_HALL','DOOR','BOTH',true),
('CENTRAL_TO_COMMONS','FIRST_CENTRAL_CORRIDOR','FIRST_COMMONS_CHAMBERS','DOOR_COMMONS','DOOR','BOTH',true),
('CENTRAL_TO_BARON','FIRST_CENTRAL_CORRIDOR','FIRST_BARON_CHAMBERS','DOOR_BARON','DOOR','BOTH',true),
('CENTRAL_TO_VISCOUNT','FIRST_CENTRAL_CORRIDOR','FIRST_VISCOUNT_CHAMBERS','DOOR_VISCOUNT','DOOR','BOTH',true),
('CENTRAL_TO_COUNT','FIRST_CENTRAL_CORRIDOR','FIRST_COUNT_CHAMBERS','DOOR_COUNT','DOOR','BOTH',true),
('FIRST_TO_BASEMENT','FIRST_STAIR_LANDING','BASEMENT_STAIR_LANDING','DOOR_BASEMENT_STAIR','STAIRS','BOTH',true),
('BASEMENT_TO_CORRIDOR','BASEMENT_STAIR_LANDING','BASEMENT_MAIN_CORRIDOR','DOOR_BASEMENT_CORRIDOR','WALK','BOTH',true),
('BASEMENT_TO_SOULS','BASEMENT_MAIN_CORRIDOR','BASEMENT_CHAMBER_OF_SOULS','DOOR_CHAMBER_OF_SOULS','DOOR','BOTH',true),
('BASEMENT_TO_ARCHIVE','BASEMENT_MAIN_CORRIDOR','BASEMENT_PERSONAL_ARCHIVE','DOOR_PERSONAL_ARCHIVE','DOOR','BOTH',true),
('BASEMENT_TO_COLLECTIONS','BASEMENT_MAIN_CORRIDOR','BASEMENT_COLLECTION_CHAMBER','DOOR_COLLECTIONS','DOOR','BOTH',true),
('BASEMENT_TO_CHRONICLE','BASEMENT_MAIN_CORRIDOR','BASEMENT_CHRONICLE_ROOM','DOOR_CHRONICLE','DOOR','BOTH',true),
('BASEMENT_TO_CONNECTIONS','BASEMENT_MAIN_CORRIDOR','BASEMENT_CONNECTION_CHAMBER','DOOR_CONNECTIONS','DOOR','BOTH',true),
('BASEMENT_TO_PREFERENCES','BASEMENT_MAIN_CORRIDOR','BASEMENT_PREFERENCE_ROOM','DOOR_PREFERENCES','DOOR','BOTH',true),
('BASEMENT_TO_SECURITY','BASEMENT_MAIN_CORRIDOR','BASEMENT_SECURITY_CHAMBER','DOOR_PERSONAL_SECURITY','DOOR','BOTH',true),
('FIRST_TO_SECOND','FIRST_STAIR_LANDING','SECOND_STAIR_LANDING','DOOR_SECOND_FLOOR_STAIR','STAIRS','BOTH',true),
('SECOND_TO_CENTRAL','SECOND_STAIR_LANDING','SECOND_CENTRAL_CORRIDOR','DOOR_SECOND_CENTRAL','WALK','BOTH',true),
('SECOND_TO_GALLERY_ENTRANCE','SECOND_CENTRAL_CORRIDOR','SECOND_GALLERY_ENTRANCE','DOOR_GALLERY_WING','DOOR','CINEMATIC',true),
('GALLERY_ENTRANCE_TO_CONCOURSE','SECOND_GALLERY_ENTRANCE','SECOND_GALLERY_CONCOURSE','DOOR_GALLERY_CONCOURSE','WALK','BOTH',true),
('GALLERY_TO_NOBLE','SECOND_CENTRAL_CORRIDOR','SECOND_NOBLE_CORRIDOR','DOOR_NOBLE_CORRIDOR','WALK','BOTH',true),
('NOBLE_TO_MARQUIS','SECOND_NOBLE_CORRIDOR','SECOND_MARQUIS_CHAMBERS','DOOR_MARQUIS','DOOR','BOTH',true),
('NOBLE_TO_DUKE','SECOND_NOBLE_CORRIDOR','SECOND_DUCAL_CHAMBERS','DOOR_DUCAL','DOOR','BOTH',true),
('NOBLE_TO_ROYAL','SECOND_NOBLE_CORRIDOR','SECOND_ROYAL_CHAMBERS','DOOR_ROYAL','DOOR','CINEMATIC',true),
('SECOND_TO_THIRD','SECOND_STAIR_LANDING','THIRD_STAIR_LANDING','DOOR_IMPERIAL_STAIR','STAIRS','CINEMATIC',true),
('THIRD_TO_ANTECHAMBER','THIRD_STAIR_LANDING','THIRD_IMPERIAL_ANTECHAMBER','DOOR_IMPERIAL_ANTECHAMBER','DOOR','CINEMATIC',true),
('ANTECHAMBER_TO_SANCTUM','THIRD_IMPERIAL_ANTECHAMBER','THIRD_IMPERIAL_SANCTUM','DOOR_IMPERIAL_SANCTUM','DOOR','CINEMATIC',true),
('SANCTUM_TO_COUNCIL','THIRD_IMPERIAL_SANCTUM','THIRD_IMPERIAL_COUNCIL','DOOR_IMPERIAL_COUNCIL','DOOR','BOTH',true),
('SANCTUM_TO_CHAMBER','THIRD_IMPERIAL_SANCTUM','THIRD_IMPERIAL_CHAMBER','DOOR_IMPERIAL_CHAMBER','DOOR','CINEMATIC',true),
('IMPERIAL_TO_EMPRESS','THIRD_IMPERIAL_CORRIDOR','THIRD_EMPRESS_CHAMBER','DOOR_EMPRESS_CHAMBER','DOOR','CINEMATIC',true),
('THIRD_TO_DECREES','THIRD_IMPERIAL_CORRIDOR','THIRD_DECREES','DOOR_DECREES','DOOR','BOTH',true),
('THIRD_TO_REALM_CONTROL','THIRD_IMPERIAL_CORRIDOR','THIRD_REALM_CONTROL','DOOR_REALM_CONTROL','DOOR','BOTH',true),
('THIRD_TO_USER_REGISTRY','THIRD_IMPERIAL_CORRIDOR','THIRD_USER_REGISTRY','DOOR_USER_REGISTRY','DOOR','BOTH',true),
('THIRD_TO_NOBILITY','THIRD_IMPERIAL_CORRIDOR','THIRD_NOBILITY_OFFICE','DOOR_NOBILITY_OFFICE','DOOR','BOTH',true),
('THIRD_TO_CHAMBER_OFFICE','THIRD_IMPERIAL_CORRIDOR','THIRD_CHAMBER_OFFICE','DOOR_CHAMBER_OFFICE','DOOR','BOTH',true),
('THIRD_TO_GALLERY_OFFICE','THIRD_IMPERIAL_CORRIDOR','THIRD_GALLERY_OFFICE','DOOR_GALLERY_OFFICE','DOOR','BOTH',true),
('THIRD_TO_ORACLE_OFFICE','THIRD_IMPERIAL_CORRIDOR','THIRD_ORACLE_OFFICE','DOOR_ORACLE_OFFICE','DOOR','BOTH',true),
('THIRD_TO_COMMUNITY_OFFICE','THIRD_IMPERIAL_CORRIDOR','THIRD_COMMUNITY_OFFICE','DOOR_COMMUNITY_OFFICE','DOOR','BOTH',true),
('THIRD_TO_BROADCAST_OFFICE','THIRD_IMPERIAL_CORRIDOR','THIRD_BROADCAST_OFFICE','DOOR_BROADCAST_OFFICE','DOOR','BOTH',true),
('THIRD_TO_STATISTICS','THIRD_IMPERIAL_CORRIDOR','THIRD_STATISTICS_OFFICE','DOOR_STATISTICS_OFFICE','DOOR','BOTH',true),
('THIRD_TO_SECURITY_OFFICE','THIRD_IMPERIAL_CORRIDOR','THIRD_SECURITY_OFFICE','DOOR_SECURITY_OFFICE','DOOR','BOTH',true),
('THIRD_TO_SYSTEM_ATELIER','THIRD_IMPERIAL_CORRIDOR','THIRD_SYSTEM_ATELIER','DOOR_SYSTEM_ATELIER','DOOR','BOTH',true),
('GRAND_TO_FIRST_STAIR','FIRST_GRAND_HALL','FIRST_STAIR_LANDING','DOOR_FIRST_STAIR','STAIRS','BOTH',true),
('GALLERY_CONCOURSE_OTM','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_OTM','DOOR_GALLERY_OTM','DOOR','BOTH',true),
('GALLERY_CONCOURSE_OTN','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_OTN','DOOR_GALLERY_OTN','DOOR','BOTH',true),
('GALLERY_CONCOURSE_CLEAVE','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_CLEAVE','DOOR_GALLERY_CLEAVE','DOOR','BOTH',true),
('GALLERY_CONCOURSE_TAPE','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_TAPE','DOOR_GALLERY_TAPE','DOOR','BOTH',true),
('GALLERY_CONCOURSE_STUFF','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_STUFF','DOOR_GALLERY_STUFF','DOOR','BOTH',true),
('GALLERY_CONCOURSE_MIX','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_MIX','DOOR_GALLERY_MIX','DOOR','BOTH',true),
('GALLERY_CONCOURSE_HANDGAG','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_HANDGAG','DOOR_GALLERY_HANDGAG','DOOR','BOTH',true),
('GALLERY_CONCOURSE_BLINDFOLD','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_BLINDFOLD','DOOR_GALLERY_BLINDFOLD','DOOR','BOTH',true),
('GALLERY_CONCOURSE_OTHER','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_OTHER','DOOR_GALLERY_OTHER','DOOR','BOTH',true),
('GALLERY_CONCOURSE_HOF','SECOND_GALLERY_CONCOURSE','SECOND_GALLERY_HALL_OF_FAME','DOOR_GALLERY_HALL_OF_FAME','DOOR','CINEMATIC',true),
('ANTECHAMBER_TO_IMPERIAL_CORRIDOR','THIRD_IMPERIAL_ANTECHAMBER','THIRD_IMPERIAL_CORRIDOR','DOOR_IMPERIAL_CORRIDOR','WALK','BOTH',true),
('REALM_CONTROL_TO_CONSOLE','THIRD_REALM_CONTROL','THIRD_REALM_CONTROL_CONSOLE','DOOR_REALM_CONTROL_CONSOLE','DOOR','BOTH',true),
('NOBILITY_TO_CAPACITY','THIRD_NOBILITY_OFFICE','THIRD_NOBILITY_CAPACITY_ROOM','DOOR_NOBILITY_CAPACITY','DOOR','BOTH',true),
('NOBILITY_TO_APPOINTMENT','THIRD_NOBILITY_OFFICE','THIRD_NOBILITY_APPOINTMENT_ROOM','DOOR_NOBILITY_APPOINTMENT','DOOR','BOTH',true),
('SECURITY_TO_MODERATION','THIRD_SECURITY_OFFICE','THIRD_MODERATION_REVIEW_ROOM','DOOR_MODERATION_REVIEW','DOOR','BOTH',true),
('SECURITY_TO_AUDIT','THIRD_SECURITY_OFFICE','THIRD_AUDIT_ARCHIVE','DOOR_AUDIT_ARCHIVE','DOOR','BOTH',true),
('SYSTEM_TO_ATMOSPHERE','THIRD_SYSTEM_ATELIER','THIRD_ATMOSPHERE_CONTROL','DOOR_ATMOSPHERE_CONTROL','DOOR','BOTH',true)
on conflict (connection_id) do update set
  from_location_id=excluded.from_location_id,
  to_location_id=excluded.to_location_id,
  door_id=excluded.door_id,
  movement_kind=excluded.movement_kind,
  transition_mode=excluded.transition_mode,
  two_way=excluded.two_way;

insert into public.gallery_corridors
(location_id,display_name,primary_accent,secondary_accent,prestige,display_order)
values
('SECOND_GALLERY_OTM','OTM','#7A1C24','#FF4D5E','STANDARD',1),
('SECOND_GALLERY_OTN','OTN','#1E2952','#6C8CFF','STANDARD',2),
('SECOND_GALLERY_CLEAVE','CLEAVE','#7C3F11','#F59E0B','STANDARD',3),
('SECOND_GALLERY_TAPE','TAPE','#374151','#EAB308','STANDARD',4),
('SECOND_GALLERY_STUFF','STUFF','#14532D','#34D399','STANDARD',5),
('SECOND_GALLERY_MIX','MIX','#4C1D95','#C084FC','STANDARD',6),
('SECOND_GALLERY_HANDGAG','HANDGAG','#1F171A','#E11D48','STANDARD',7),
('SECOND_GALLERY_BLINDFOLD','BLINDFOLD','#0F172A','#FBBF24','STANDARD',8),
('SECOND_GALLERY_OTHER','OTHER','#134E4A','#2DD4BF','STANDARD',9),
('SECOND_GALLERY_HALL_OF_FAME','HALL OF FAME','#78350F','#FDE047','HIGHEST',10)
on conflict (location_id) do update set
  display_name=excluded.display_name,
  primary_accent=excluded.primary_accent,
  secondary_accent=excluded.secondary_accent,
  prestige=excluded.prestige,
  display_order=excluded.display_order;

-- Default community rooms are created once and remain editable by authorized administrators.
insert into public.community_spaces
  (location_id, slug, display_name, description, visibility_state, status)
values
  ('FIRST_COMMUNITY_HALL', 'community-hall', 'The Community Hall',
   'The central gathering space for resident discussion, introductions and shared notices.',
   'PUBLIC', 'ACTIVE'),
  ('FIRST_ENVOY_NOTICE_ROOM', 'envoy-notices', 'Envoy Notice Room',
   'Diplomatic notices, introductions and messages intended for the castle community.',
   'PUBLIC', 'ACTIVE')
on conflict (slug) do update set
  location_id = excluded.location_id,
  display_name = excluded.display_name,
  description = excluded.description,
  visibility_state = excluded.visibility_state,
  status = excluded.status;

insert into public.oracle_configuration (singleton, enabled, configuration)
values (true, true, '{"mode":"REFLECTIVE_GUIDANCE","missions_enabled":false,"tribute_enabled":false}'::jsonb)
on conflict (singleton) do nothing;

insert into public.atmosphere_settings (singleton)
values (true)
on conflict (singleton) do nothing;

create unique index if not exists npc_dialogue_npc_trigger_order_uidx
  on public.npc_dialogue(npc_id, trigger_code, display_order);

insert into public.npc_definitions (npc_code, display_name, role_code, location_id, active)
values
  ('GATEWARDEN', 'Captain Alaric', 'GATE_GUARD', 'ENTRANCE_GATEHOUSE', true),
  ('HOUSEKEEPER_MARA', 'Mara', 'HOUSEKEEPER', 'BASEMENT_MAIN_CORRIDOR', true),
  ('GRAND_HALL_GUIDE', 'Ilyan', 'GUIDE', 'FIRST_GRAND_HALL', true),
  ('ORACLE_ATTENDANT', 'Orin', 'ARCHIVE_ATTENDANT', 'FIRST_ORACLE_CHAMBER', true),
  ('ENVOY_ATTENDANT', 'Sera', 'CHAMBER_ATTENDANT', 'FIRST_ENVOY_RECEPTION', true),
  ('GALLERY_ATTENDANT', 'Aurel', 'GALLERY_ATTENDANT', 'SECOND_GALLERY_CONCOURSE', true),
  ('IMPERIAL_SENTRY', 'Veyra', 'SENTRY', 'THIRD_IMPERIAL_ANTECHAMBER', true),
  ('PERSONAL_ARCHIVIST', 'Edrin', 'ARCHIVE_ATTENDANT', 'BASEMENT_PERSONAL_ARCHIVE', true),
  ('CHAMBERMAID_ELARA', 'Elara', 'MAID', 'BASEMENT_CHAMBER_OF_SOULS', true),
  ('NOBLE_DOOR_ATTENDANT', 'Renn', 'DOOR_ATTENDANT', 'SECOND_NOBLE_CORRIDOR', true)
on conflict (npc_code) do update set
  display_name = excluded.display_name,
  role_code = excluded.role_code,
  location_id = excluded.location_id,
  active = excluded.active;

insert into public.npc_dialogue
  (npc_id, trigger_code, dialogue_text, required_access_class, display_order)
select nd.id, seed.trigger_code, seed.dialogue_text, 'PUBLIC', seed.display_order
from (values
  ('GATEWARDEN','GREETING','Welcome to the Gatehouse. I keep the outer threshold in order and can explain the formal route into the castle.',1),
  ('GATEWARDEN','FACILITIES','The Gatehouse provides guest information, access guidance and the Signet Portal. Registration and account matters are handled at the Portal.',2),
  ('GATEWARDEN','ACCESS','A signet confirms identity, not rank or authority. I cannot grant passage to a restricted chamber or alter anyone''s title.',3),
  ('HOUSEKEEPER_MARA','GREETING','You are welcome in the lower corridor. I keep the household passage in order and can help you find your own rooms.',1),
  ('HOUSEKEEPER_MARA','FACILITIES','The basement holds each resident''s private Chamber of Souls, personal archive, collections, chronicle, connections, preferences and security rooms.',2),
  ('GRAND_HALL_GUIDE','GREETING','Welcome to the Grand Hall. The castle''s public and resident routes gather around this great reception chamber.',1),
  ('GRAND_HALL_GUIDE','FACILITIES','The First Floor contains the Royal Registry, public announcements, Oracle Walkway, Envoy Walkway, Community Hall and lower noble chambers.',2),
  ('ORACLE_ATTENDANT','GREETING','The Oracle offers a quiet place for reflection and the preservation of personal thoughts. There are no trials or tribute here.',1),
  ('ORACLE_ATTENDANT','FACILITIES','You may choose a reflection prompt and preserve your response in your private Oracle archive. Only your signet can read those entries.',2),
  ('ENVOY_ATTENDANT','GREETING','The Envoy Walkway is a place for messages, introductions and civil exchange between residents.',1),
  ('ENVOY_ATTENDANT','FACILITIES','The notice room carries community messages. The Community Hall is the place for resident discussions and replies.',2),
  ('GALLERY_ATTENDANT','GREETING','Welcome to the Gallery Wing. Ten permanent corridors hold the castle''s curated collections.',1),
  ('GALLERY_ATTENDANT','FACILITIES','Each corridor has its own restrained visual identity. The Hall of Fame is the highest distinction and is reserved for its designated collection.',2),
  ('IMPERIAL_SENTRY','GREETING','This is the Imperial Antechamber. I maintain its threshold and follow the access rules established by the sovereign authority.',1),
  ('IMPERIAL_SENTRY','ACCESS','Imperial passage is never granted by title display alone. The relevant chamber and administrative permissions are checked by the castle itself.',2),
  ('PERSONAL_ARCHIVIST','GREETING','I attend the personal archive. Your saved records remain private to your own member identity.',1),
  ('PERSONAL_ARCHIVIST','FACILITIES','This archive preserves records and collections you choose to keep. It is not an inventory for loot or an exchange economy.',2),
  ('CHAMBERMAID_ELARA','GREETING','Welcome to your Chamber of Souls. I can help with the ordinary arrangements and comforts of your private rooms.',1),
  ('CHAMBERMAID_ELARA','FACILITIES','Your signet chamber contains your identity, personal archive, collections, chronicle, connections, preferences and account security.',2),
  ('NOBLE_DOOR_ATTENDANT','GREETING','I attend the noble corridor doors. I can explain the routes that your signet is currently permitted to open.',1),
  ('NOBLE_DOOR_ATTENDANT','ACCESS','A title may determine a rank-based route only where that chamber has configured such a policy. It does not grant unrelated permissions.',2)
) as seed(npc_code, trigger_code, dialogue_text, display_order)
join public.npc_definitions nd on nd.npc_code = seed.npc_code
on conflict (npc_id, trigger_code, display_order) do update set
  dialogue_text = excluded.dialogue_text,
  required_access_class = excluded.required_access_class,
  active = true;

-- ---------------------------------------------------------------------------

commit;

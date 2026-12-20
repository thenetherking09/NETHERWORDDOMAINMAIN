export type CastleFloor = "ENTRANCE" | "BASEMENT" | "FIRST" | "SECOND" | "THIRD";

export type AccessClass =
  | "PUBLIC"
  | "AUTHENTICATED"
  | "OWNER"
  | "INVITATION"
  | "RANK_POLICY"
  | "PERMISSION"
  | "SOVEREIGN"
  | "RESTRICTED";

export interface WorldLocation {
  id: string;
  name: string;
  floor: CastleFloor;
  access: AccessClass;
  kind: "threshold" | "corridor" | "hall" | "chamber" | "office" | "gallery";
  ownerMemberId?: string;
}

export interface MemberChamberLocation extends WorldLocation {
  id: `MEMBER_CHAMBER:${string}`;
  floor: "BASEMENT";
  access: "OWNER";
  kind: "chamber";
  ownerMemberId: string;
}

export function createMemberChamberLocation(memberId: string): MemberChamberLocation {
  const normalizedId = memberId.trim();
  if (!normalizedId) throw new Error("A member ID is required to create a chamber location.");
  return {
    id: `MEMBER_CHAMBER:${normalizedId}`,
    name: "Personal Chamber",
    floor: "BASEMENT",
    access: "OWNER",
    kind: "chamber",
    ownerMemberId: normalizedId,
  };
}

const entries = [
  ["ENTRANCE_GATE", "Dark Castle Gate", "ENTRANCE", "PUBLIC", "threshold"],
  ["ENTRANCE_GATEHOUSE", "Gatehouse", "ENTRANCE", "PUBLIC", "hall"],
  ["ENTRANCE_SIGNET_PORTAL", "Signet Portal", "ENTRANCE", "PUBLIC", "threshold"],
  ["ENTRANCE_ENTRY_PORTAL", "Realm Entry Portal", "ENTRANCE", "AUTHENTICATED", "threshold"],
  ["ENTRANCE_GUEST_INFO", "Guest Information", "ENTRANCE", "PUBLIC", "hall"],
  ["ENTRANCE_ACCESS_GUIDANCE", "Access Guidance", "ENTRANCE", "PUBLIC", "hall"],

  ["BASEMENT_STAIR_LANDING", "Basement Stair Landing", "BASEMENT", "AUTHENTICATED", "corridor"],
  ["BASEMENT_MAIN_CORRIDOR", "Chamber Corridor", "BASEMENT", "AUTHENTICATED", "corridor"],
  ["BASEMENT_CHAMBER_OF_SOULS", "Chamber of Souls", "BASEMENT", "OWNER", "chamber"],
  ["BASEMENT_PERSONAL_ARCHIVE", "Personal Archive", "BASEMENT", "OWNER", "chamber"],
  ["BASEMENT_COLLECTION_CHAMBER", "Collection Chamber", "BASEMENT", "OWNER", "chamber"],
  ["BASEMENT_CHRONICLE_ROOM", "Chronicle Room", "BASEMENT", "OWNER", "chamber"],
  ["BASEMENT_CONNECTION_CHAMBER", "Connection Chamber", "BASEMENT", "OWNER", "chamber"],
  ["BASEMENT_PREFERENCE_ROOM", "Preference Room", "BASEMENT", "OWNER", "chamber"],
  ["BASEMENT_SECURITY_CHAMBER", "Security Chamber", "BASEMENT", "OWNER", "chamber"],

  ["FIRST_STAIR_LANDING", "First Floor Stair Landing", "FIRST", "AUTHENTICATED", "corridor"],
  ["FIRST_GRAND_HALL", "Grand Hall", "FIRST", "AUTHENTICATED", "hall"],
  ["FIRST_GUEST_HALL", "Guest Hall", "FIRST", "PUBLIC", "hall"],
  ["FIRST_CENTRAL_CORRIDOR", "Central Corridor", "FIRST", "AUTHENTICATED", "corridor"],
  ["FIRST_ROYAL_REGISTRY", "Royal Registry", "FIRST", "PUBLIC", "hall"],
  ["FIRST_ANNOUNCEMENT_HALL", "Announcement Hall", "FIRST", "PUBLIC", "hall"],
  ["FIRST_ORACLE_WALKWAY", "Oracle Walkway", "FIRST", "AUTHENTICATED", "corridor"],
  ["FIRST_ORACLE_CHAMBER", "Oracle Chamber", "FIRST", "AUTHENTICATED", "chamber"],
  ["FIRST_ORACLE_ARCHIVE", "Oracle Archive", "FIRST", "PERMISSION", "chamber"],
  ["FIRST_ENVOY_WALKWAY", "Envoy Walkway", "FIRST", "AUTHENTICATED", "corridor"],
  ["FIRST_ENVOY_RECEPTION", "Envoy Reception", "FIRST", "AUTHENTICATED", "hall"],
  ["FIRST_ENVOY_NOTICE_ROOM", "Envoy Notice Room", "FIRST", "AUTHENTICATED", "hall"],
  ["FIRST_COMMUNITY_HALL", "Community Hall", "FIRST", "AUTHENTICATED", "hall"],
  ["FIRST_COMMONS_CHAMBERS", "Commons Chambers", "FIRST", "RANK_POLICY", "chamber"],
  ["FIRST_BARON_CHAMBERS", "Baron Chambers", "FIRST", "RANK_POLICY", "chamber"],
  ["FIRST_VISCOUNT_CHAMBERS", "Viscount Chambers", "FIRST", "RANK_POLICY", "chamber"],
  ["FIRST_COUNT_CHAMBERS", "Count Chambers", "FIRST", "RANK_POLICY", "chamber"],

  ["SECOND_STAIR_LANDING", "Second Floor Stair Landing", "SECOND", "AUTHENTICATED", "corridor"],
  ["SECOND_CENTRAL_CORRIDOR", "Second Floor Central Corridor", "SECOND", "AUTHENTICATED", "corridor"],
  ["SECOND_GALLERY_ENTRANCE", "Gallery Entrance", "SECOND", "AUTHENTICATED", "threshold"],
  ["SECOND_GALLERY_CONCOURSE", "Gallery Concourse", "SECOND", "AUTHENTICATED", "corridor"],
  ["SECOND_NOBLE_CORRIDOR", "Noble Corridor", "SECOND", "AUTHENTICATED", "corridor"],
  ["SECOND_GALLERY_OTM", "OTM Gallery", "SECOND", "AUTHENTICATED", "gallery"],
  ["SECOND_GALLERY_OTN", "OTN Gallery", "SECOND", "AUTHENTICATED", "gallery"],
  ["SECOND_GALLERY_CLEAVE", "CLEAVE Gallery", "SECOND", "AUTHENTICATED", "gallery"],
  ["SECOND_GALLERY_TAPE", "TAPE Gallery", "SECOND", "AUTHENTICATED", "gallery"],
  ["SECOND_GALLERY_STUFF", "STUFF Gallery", "SECOND", "AUTHENTICATED", "gallery"],
  ["SECOND_GALLERY_MIX", "MIX Gallery", "SECOND", "AUTHENTICATED", "gallery"],
  ["SECOND_GALLERY_HANDGAG", "HANDGAG Gallery", "SECOND", "AUTHENTICATED", "gallery"],
  ["SECOND_GALLERY_BLINDFOLD", "BLINDFOLD Gallery", "SECOND", "AUTHENTICATED", "gallery"],
  ["SECOND_GALLERY_OTHER", "OTHER Gallery", "SECOND", "AUTHENTICATED", "gallery"],
  ["SECOND_GALLERY_HALL_OF_FAME", "Hall of Fame", "SECOND", "AUTHENTICATED", "gallery"],
  ["SECOND_MARQUIS_CHAMBERS", "Marquisate Chambers", "SECOND", "RANK_POLICY", "chamber"],
  ["SECOND_DUCAL_CHAMBERS", "Ducal Chambers", "SECOND", "RANK_POLICY", "chamber"],
  ["SECOND_ROYAL_CHAMBERS", "Royal Chambers", "SECOND", "RANK_POLICY", "chamber"],

  ["THIRD_STAIR_LANDING", "Third Floor Stair Landing", "THIRD", "SOVEREIGN", "corridor"],
  ["THIRD_IMPERIAL_ANTECHAMBER", "Imperial Antechamber", "THIRD", "SOVEREIGN", "hall"],
  ["THIRD_IMPERIAL_SANCTUM", "Imperial Sanctum", "THIRD", "SOVEREIGN", "chamber"],
  ["THIRD_IMPERIAL_CORRIDOR", "Imperial Corridor", "THIRD", "SOVEREIGN", "corridor"],
  ["THIRD_IMPERIAL_COUNCIL", "Imperial Council", "THIRD", "SOVEREIGN", "hall"],
  ["THIRD_IMPERIAL_CHAMBER", "Imperial Chamber", "THIRD", "SOVEREIGN", "chamber"],
  ["THIRD_EMPRESS_CHAMBER", "Empress Chamber", "THIRD", "PERMISSION", "chamber"],
  ["THIRD_DECREES", "Decree Chamber", "THIRD", "PERMISSION", "office"],
  ["THIRD_REALM_CONTROL", "Realm Control", "THIRD", "PERMISSION", "office"],
  ["THIRD_USER_REGISTRY", "User Registry Office", "THIRD", "PERMISSION", "office"],
  ["THIRD_NOBILITY_OFFICE", "Nobility Office", "THIRD", "PERMISSION", "office"],
  ["THIRD_CHAMBER_OFFICE", "Chamber Office", "THIRD", "PERMISSION", "office"],
  ["THIRD_GALLERY_OFFICE", "Gallery Office", "THIRD", "PERMISSION", "office"],
  ["THIRD_ORACLE_OFFICE", "Oracle Office", "THIRD", "PERMISSION", "office"],
  ["THIRD_COMMUNITY_OFFICE", "Community Office", "THIRD", "PERMISSION", "office"],
  ["THIRD_BROADCAST_OFFICE", "Broadcast Office", "THIRD", "PERMISSION", "office"],
  ["THIRD_STATISTICS_OFFICE", "Statistics Office", "THIRD", "PERMISSION", "office"],
  ["THIRD_SECURITY_OFFICE", "Security Office", "THIRD", "PERMISSION", "office"],
  ["THIRD_SYSTEM_ATELIER", "System Atelier", "THIRD", "PERMISSION", "office"],
  ["THIRD_REALM_CONTROL_CONSOLE", "Realm Control Console", "THIRD", "PERMISSION", "office"],
  ["THIRD_NOBILITY_CAPACITY_ROOM", "Nobility Capacity Room", "THIRD", "PERMISSION", "office"],
  ["THIRD_NOBILITY_APPOINTMENT_ROOM", "Nobility Appointment Room", "THIRD", "PERMISSION", "office"],
  ["THIRD_MODERATION_REVIEW_ROOM", "Moderation Review Room", "THIRD", "PERMISSION", "office"],
  ["THIRD_AUDIT_ARCHIVE", "Audit Archive", "THIRD", "PERMISSION", "office"],
  ["THIRD_ATMOSPHERE_CONTROL", "Atmosphere Control", "THIRD", "PERMISSION", "office"],
] as const;

export const WORLD_LOCATIONS: readonly WorldLocation[] = entries.map(
  ([id, name, floor, access, kind]) => ({
    id,
    name,
    floor,
    access,
    kind,
  }),
);

export const GALLERY_LOCATION_IDS = [
  "SECOND_GALLERY_OTM",
  "SECOND_GALLERY_OTN",
  "SECOND_GALLERY_CLEAVE",
  "SECOND_GALLERY_TAPE",
  "SECOND_GALLERY_STUFF",
  "SECOND_GALLERY_MIX",
  "SECOND_GALLERY_HANDGAG",
  "SECOND_GALLERY_BLINDFOLD",
  "SECOND_GALLERY_OTHER",
  "SECOND_GALLERY_HALL_OF_FAME",
] as const;

if (GALLERY_LOCATION_IDS.length !== 10) {
  throw new Error("The Gallery Wing must contain exactly ten canonical corridors.");
}

export function getWorldLocation(id: string): WorldLocation | undefined {
  return WORLD_LOCATIONS.find((location) => location.id === id);
}

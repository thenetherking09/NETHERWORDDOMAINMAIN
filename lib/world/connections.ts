import { WORLD_LOCATIONS } from "./locations";

export type MovementKind = "WALK" | "STAIRS" | "DOOR";
export type TransitionMode = "CINEMATIC" | "INSTANT" | "BOTH";

export interface WorldConnection {
  id: string;
  from: string;
  to: string;
  doorId: string;
  movement: MovementKind;
  transition: TransitionMode;
  twoWay: boolean;
}

export const WORLD_CONNECTIONS: readonly WorldConnection[] = [
  { id: "GATE_TO_GATEHOUSE", from: "ENTRANCE_GATE", to: "ENTRANCE_GATEHOUSE", doorId: "DOOR_OUTER_GATE", movement: "DOOR", transition: "CINEMATIC", twoWay: true },
  { id: "GATEHOUSE_TO_SIGNET", from: "ENTRANCE_GATEHOUSE", to: "ENTRANCE_SIGNET_PORTAL", doorId: "DOOR_SIGNET_THRESHOLD", movement: "WALK", transition: "BOTH", twoWay: true },
  { id: "SIGNET_TO_ENTRY", from: "ENTRANCE_SIGNET_PORTAL", to: "ENTRANCE_ENTRY_PORTAL", doorId: "DOOR_REALM_ENTRY", movement: "DOOR", transition: "CINEMATIC", twoWay: false },
  { id: "GATEHOUSE_TO_GUEST_INFO", from: "ENTRANCE_GATEHOUSE", to: "ENTRANCE_GUEST_INFO", doorId: "DOOR_GUEST_INFO", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "GATEHOUSE_TO_GUIDANCE", from: "ENTRANCE_GATEHOUSE", to: "ENTRANCE_ACCESS_GUIDANCE", doorId: "DOOR_ACCESS_GUIDANCE", movement: "DOOR", transition: "BOTH", twoWay: true },

  { id: "ENTRY_TO_GRAND_HALL", from: "ENTRANCE_ENTRY_PORTAL", to: "FIRST_GRAND_HALL", doorId: "DOOR_GRAND_HALL", movement: "DOOR", transition: "CINEMATIC", twoWay: false },
  { id: "GRAND_TO_GUEST_HALL", from: "FIRST_GRAND_HALL", to: "FIRST_GUEST_HALL", doorId: "DOOR_GUEST_HALL", movement: "WALK", transition: "BOTH", twoWay: true },
  { id: "GRAND_TO_CENTRAL", from: "FIRST_GRAND_HALL", to: "FIRST_CENTRAL_CORRIDOR", doorId: "DOOR_FIRST_CENTRAL", movement: "WALK", transition: "BOTH", twoWay: true },
  { id: "GRAND_TO_REGISTRY", from: "FIRST_GRAND_HALL", to: "FIRST_ROYAL_REGISTRY", doorId: "DOOR_REGISTRY", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "GRAND_TO_ANNOUNCEMENTS", from: "FIRST_GRAND_HALL", to: "FIRST_ANNOUNCEMENT_HALL", doorId: "DOOR_ANNOUNCEMENTS", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "CENTRAL_TO_ORACLE", from: "FIRST_CENTRAL_CORRIDOR", to: "FIRST_ORACLE_WALKWAY", doorId: "DOOR_ORACLE_WALKWAY", movement: "WALK", transition: "BOTH", twoWay: true },
  { id: "ORACLE_TO_CHAMBER", from: "FIRST_ORACLE_WALKWAY", to: "FIRST_ORACLE_CHAMBER", doorId: "DOOR_ORACLE_CHAMBER", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "ORACLE_TO_ARCHIVE", from: "FIRST_ORACLE_CHAMBER", to: "FIRST_ORACLE_ARCHIVE", doorId: "DOOR_ORACLE_ARCHIVE", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "CENTRAL_TO_ENVOY", from: "FIRST_CENTRAL_CORRIDOR", to: "FIRST_ENVOY_WALKWAY", doorId: "DOOR_ENVOY_WALKWAY", movement: "WALK", transition: "BOTH", twoWay: true },
  { id: "ENVOY_TO_RECEPTION", from: "FIRST_ENVOY_WALKWAY", to: "FIRST_ENVOY_RECEPTION", doorId: "DOOR_ENVOY_RECEPTION", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "ENVOY_TO_NOTICES", from: "FIRST_ENVOY_WALKWAY", to: "FIRST_ENVOY_NOTICE_ROOM", doorId: "DOOR_ENVOY_NOTICES", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "CENTRAL_TO_COMMUNITY", from: "FIRST_CENTRAL_CORRIDOR", to: "FIRST_COMMUNITY_HALL", doorId: "DOOR_COMMUNITY_HALL", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "CENTRAL_TO_COMMONS", from: "FIRST_CENTRAL_CORRIDOR", to: "FIRST_COMMONS_CHAMBERS", doorId: "DOOR_COMMONS", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "CENTRAL_TO_BARON", from: "FIRST_CENTRAL_CORRIDOR", to: "FIRST_BARON_CHAMBERS", doorId: "DOOR_BARON", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "CENTRAL_TO_VISCOUNT", from: "FIRST_CENTRAL_CORRIDOR", to: "FIRST_VISCOUNT_CHAMBERS", doorId: "DOOR_VISCOUNT", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "CENTRAL_TO_COUNT", from: "FIRST_CENTRAL_CORRIDOR", to: "FIRST_COUNT_CHAMBERS", doorId: "DOOR_COUNT", movement: "DOOR", transition: "BOTH", twoWay: true },

  { id: "FIRST_TO_BASEMENT", from: "FIRST_STAIR_LANDING", to: "BASEMENT_STAIR_LANDING", doorId: "DOOR_BASEMENT_STAIR", movement: "STAIRS", transition: "BOTH", twoWay: true },
  { id: "BASEMENT_TO_CORRIDOR", from: "BASEMENT_STAIR_LANDING", to: "BASEMENT_MAIN_CORRIDOR", doorId: "DOOR_BASEMENT_CORRIDOR", movement: "WALK", transition: "BOTH", twoWay: true },
  { id: "BASEMENT_TO_SOULS", from: "BASEMENT_MAIN_CORRIDOR", to: "BASEMENT_CHAMBER_OF_SOULS", doorId: "DOOR_CHAMBER_OF_SOULS", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "BASEMENT_TO_ARCHIVE", from: "BASEMENT_MAIN_CORRIDOR", to: "BASEMENT_PERSONAL_ARCHIVE", doorId: "DOOR_PERSONAL_ARCHIVE", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "BASEMENT_TO_COLLECTIONS", from: "BASEMENT_MAIN_CORRIDOR", to: "BASEMENT_COLLECTION_CHAMBER", doorId: "DOOR_COLLECTIONS", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "BASEMENT_TO_CHRONICLE", from: "BASEMENT_MAIN_CORRIDOR", to: "BASEMENT_CHRONICLE_ROOM", doorId: "DOOR_CHRONICLE", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "BASEMENT_TO_CONNECTIONS", from: "BASEMENT_MAIN_CORRIDOR", to: "BASEMENT_CONNECTION_CHAMBER", doorId: "DOOR_CONNECTIONS", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "BASEMENT_TO_PREFERENCES", from: "BASEMENT_MAIN_CORRIDOR", to: "BASEMENT_PREFERENCE_ROOM", doorId: "DOOR_PREFERENCES", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "BASEMENT_TO_SECURITY", from: "BASEMENT_MAIN_CORRIDOR", to: "BASEMENT_SECURITY_CHAMBER", doorId: "DOOR_PERSONAL_SECURITY", movement: "DOOR", transition: "BOTH", twoWay: true },

  { id: "FIRST_TO_SECOND", from: "FIRST_STAIR_LANDING", to: "SECOND_STAIR_LANDING", doorId: "DOOR_SECOND_FLOOR_STAIR", movement: "STAIRS", transition: "BOTH", twoWay: true },
  { id: "SECOND_TO_CENTRAL", from: "SECOND_STAIR_LANDING", to: "SECOND_CENTRAL_CORRIDOR", doorId: "DOOR_SECOND_CENTRAL", movement: "WALK", transition: "BOTH", twoWay: true },
  { id: "SECOND_TO_GALLERY_ENTRANCE", from: "SECOND_CENTRAL_CORRIDOR", to: "SECOND_GALLERY_ENTRANCE", doorId: "DOOR_GALLERY_WING", movement: "DOOR", transition: "CINEMATIC", twoWay: true },
  { id: "GALLERY_ENTRANCE_TO_CONCOURSE", from: "SECOND_GALLERY_ENTRANCE", to: "SECOND_GALLERY_CONCOURSE", doorId: "DOOR_GALLERY_CONCOURSE", movement: "WALK", transition: "BOTH", twoWay: true },
  { id: "GALLERY_TO_NOBLE", from: "SECOND_CENTRAL_CORRIDOR", to: "SECOND_NOBLE_CORRIDOR", doorId: "DOOR_NOBLE_CORRIDOR", movement: "WALK", transition: "BOTH", twoWay: true },
  { id: "NOBLE_TO_MARQUIS", from: "SECOND_NOBLE_CORRIDOR", to: "SECOND_MARQUIS_CHAMBERS", doorId: "DOOR_MARQUIS", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "NOBLE_TO_DUKE", from: "SECOND_NOBLE_CORRIDOR", to: "SECOND_DUCAL_CHAMBERS", doorId: "DOOR_DUCAL", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "NOBLE_TO_ROYAL", from: "SECOND_NOBLE_CORRIDOR", to: "SECOND_ROYAL_CHAMBERS", doorId: "DOOR_ROYAL", movement: "DOOR", transition: "CINEMATIC", twoWay: true },

  { id: "SECOND_TO_THIRD", from: "SECOND_STAIR_LANDING", to: "THIRD_STAIR_LANDING", doorId: "DOOR_IMPERIAL_STAIR", movement: "STAIRS", transition: "CINEMATIC", twoWay: true },
  { id: "THIRD_TO_ANTECHAMBER", from: "THIRD_STAIR_LANDING", to: "THIRD_IMPERIAL_ANTECHAMBER", doorId: "DOOR_IMPERIAL_ANTECHAMBER", movement: "DOOR", transition: "CINEMATIC", twoWay: true },
  { id: "ANTECHAMBER_TO_SANCTUM", from: "THIRD_IMPERIAL_ANTECHAMBER", to: "THIRD_IMPERIAL_SANCTUM", doorId: "DOOR_IMPERIAL_SANCTUM", movement: "DOOR", transition: "CINEMATIC", twoWay: true },
  { id: "SANCTUM_TO_COUNCIL", from: "THIRD_IMPERIAL_SANCTUM", to: "THIRD_IMPERIAL_COUNCIL", doorId: "DOOR_IMPERIAL_COUNCIL", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "SANCTUM_TO_CHAMBER", from: "THIRD_IMPERIAL_SANCTUM", to: "THIRD_IMPERIAL_CHAMBER", doorId: "DOOR_IMPERIAL_CHAMBER", movement: "DOOR", transition: "CINEMATIC", twoWay: true },
  { id: "IMPERIAL_TO_EMPRESS", from: "THIRD_IMPERIAL_CORRIDOR", to: "THIRD_EMPRESS_CHAMBER", doorId: "DOOR_EMPRESS_CHAMBER", movement: "DOOR", transition: "CINEMATIC", twoWay: true },
  { id: "THIRD_TO_DECREES", from: "THIRD_IMPERIAL_CORRIDOR", to: "THIRD_DECREES", doorId: "DOOR_DECREES", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "THIRD_TO_REALM_CONTROL", from: "THIRD_IMPERIAL_CORRIDOR", to: "THIRD_REALM_CONTROL", doorId: "DOOR_REALM_CONTROL", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "THIRD_TO_USER_REGISTRY", from: "THIRD_IMPERIAL_CORRIDOR", to: "THIRD_USER_REGISTRY", doorId: "DOOR_USER_REGISTRY", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "THIRD_TO_NOBILITY", from: "THIRD_IMPERIAL_CORRIDOR", to: "THIRD_NOBILITY_OFFICE", doorId: "DOOR_NOBILITY_OFFICE", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "THIRD_TO_CHAMBER_OFFICE", from: "THIRD_IMPERIAL_CORRIDOR", to: "THIRD_CHAMBER_OFFICE", doorId: "DOOR_CHAMBER_OFFICE", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "THIRD_TO_GALLERY_OFFICE", from: "THIRD_IMPERIAL_CORRIDOR", to: "THIRD_GALLERY_OFFICE", doorId: "DOOR_GALLERY_OFFICE", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "THIRD_TO_ORACLE_OFFICE", from: "THIRD_IMPERIAL_CORRIDOR", to: "THIRD_ORACLE_OFFICE", doorId: "DOOR_ORACLE_OFFICE", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "THIRD_TO_COMMUNITY_OFFICE", from: "THIRD_IMPERIAL_CORRIDOR", to: "THIRD_COMMUNITY_OFFICE", doorId: "DOOR_COMMUNITY_OFFICE", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "THIRD_TO_BROADCAST_OFFICE", from: "THIRD_IMPERIAL_CORRIDOR", to: "THIRD_BROADCAST_OFFICE", doorId: "DOOR_BROADCAST_OFFICE", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "THIRD_TO_STATISTICS", from: "THIRD_IMPERIAL_CORRIDOR", to: "THIRD_STATISTICS_OFFICE", doorId: "DOOR_STATISTICS_OFFICE", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "THIRD_TO_SECURITY_OFFICE", from: "THIRD_IMPERIAL_CORRIDOR", to: "THIRD_SECURITY_OFFICE", doorId: "DOOR_SECURITY_OFFICE", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "THIRD_TO_SYSTEM_ATELIER", from: "THIRD_IMPERIAL_CORRIDOR", to: "THIRD_SYSTEM_ATELIER", doorId: "DOOR_SYSTEM_ATELIER", movement: "DOOR", transition: "BOTH", twoWay: true },

  { id: "GRAND_TO_FIRST_STAIR", from: "FIRST_GRAND_HALL", to: "FIRST_STAIR_LANDING", doorId: "DOOR_FIRST_STAIR", movement: "STAIRS", transition: "BOTH", twoWay: true },
  { id: "GALLERY_CONCOURSE_OTM", from: "SECOND_GALLERY_CONCOURSE", to: "SECOND_GALLERY_OTM", doorId: "DOOR_GALLERY_OTM", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "GALLERY_CONCOURSE_OTN", from: "SECOND_GALLERY_CONCOURSE", to: "SECOND_GALLERY_OTN", doorId: "DOOR_GALLERY_OTN", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "GALLERY_CONCOURSE_CLEAVE", from: "SECOND_GALLERY_CONCOURSE", to: "SECOND_GALLERY_CLEAVE", doorId: "DOOR_GALLERY_CLEAVE", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "GALLERY_CONCOURSE_TAPE", from: "SECOND_GALLERY_CONCOURSE", to: "SECOND_GALLERY_TAPE", doorId: "DOOR_GALLERY_TAPE", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "GALLERY_CONCOURSE_STUFF", from: "SECOND_GALLERY_CONCOURSE", to: "SECOND_GALLERY_STUFF", doorId: "DOOR_GALLERY_STUFF", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "GALLERY_CONCOURSE_MIX", from: "SECOND_GALLERY_CONCOURSE", to: "SECOND_GALLERY_MIX", doorId: "DOOR_GALLERY_MIX", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "GALLERY_CONCOURSE_HANDGAG", from: "SECOND_GALLERY_CONCOURSE", to: "SECOND_GALLERY_HANDGAG", doorId: "DOOR_GALLERY_HANDGAG", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "GALLERY_CONCOURSE_BLINDFOLD", from: "SECOND_GALLERY_CONCOURSE", to: "SECOND_GALLERY_BLINDFOLD", doorId: "DOOR_GALLERY_BLINDFOLD", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "GALLERY_CONCOURSE_OTHER", from: "SECOND_GALLERY_CONCOURSE", to: "SECOND_GALLERY_OTHER", doorId: "DOOR_GALLERY_OTHER", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "GALLERY_CONCOURSE_HOF", from: "SECOND_GALLERY_CONCOURSE", to: "SECOND_GALLERY_HALL_OF_FAME", doorId: "DOOR_GALLERY_HALL_OF_FAME", movement: "DOOR", transition: "CINEMATIC", twoWay: true },
  { id: "ANTECHAMBER_TO_IMPERIAL_CORRIDOR", from: "THIRD_IMPERIAL_ANTECHAMBER", to: "THIRD_IMPERIAL_CORRIDOR", doorId: "DOOR_IMPERIAL_CORRIDOR", movement: "WALK", transition: "BOTH", twoWay: true },
  { id: "REALM_CONTROL_TO_CONSOLE", from: "THIRD_REALM_CONTROL", to: "THIRD_REALM_CONTROL_CONSOLE", doorId: "DOOR_REALM_CONTROL_CONSOLE", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "NOBILITY_TO_CAPACITY", from: "THIRD_NOBILITY_OFFICE", to: "THIRD_NOBILITY_CAPACITY_ROOM", doorId: "DOOR_NOBILITY_CAPACITY", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "NOBILITY_TO_APPOINTMENT", from: "THIRD_NOBILITY_OFFICE", to: "THIRD_NOBILITY_APPOINTMENT_ROOM", doorId: "DOOR_NOBILITY_APPOINTMENT", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "SECURITY_TO_MODERATION", from: "THIRD_SECURITY_OFFICE", to: "THIRD_MODERATION_REVIEW_ROOM", doorId: "DOOR_MODERATION_REVIEW", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "SECURITY_TO_AUDIT", from: "THIRD_SECURITY_OFFICE", to: "THIRD_AUDIT_ARCHIVE", doorId: "DOOR_AUDIT_ARCHIVE", movement: "DOOR", transition: "BOTH", twoWay: true },
  { id: "SYSTEM_TO_ATMOSPHERE", from: "THIRD_SYSTEM_ATELIER", to: "THIRD_ATMOSPHERE_CONTROL", doorId: "DOOR_ATMOSPHERE_CONTROL", movement: "DOOR", transition: "BOTH", twoWay: true },
] as const satisfies readonly WorldConnection[];

const knownLocationIds = new Set(WORLD_LOCATIONS.map((location) => location.id));
const connectionIds = new Set<string>();

for (const connection of WORLD_CONNECTIONS) {
  if (!knownLocationIds.has(connection.from) || !knownLocationIds.has(connection.to)) {
    throw new Error(`World connection ${connection.id} references an unknown location.`);
  }
  if (connectionIds.has(connection.id)) {
    throw new Error(`Duplicate world connection ID: ${connection.id}`);
  }
  connectionIds.add(connection.id);
}

function isMemberChamberId(locationId: string): boolean {
  return /^MEMBER_CHAMBER:[a-zA-Z0-9-]+$/.test(locationId);
}

export function getAdjacentConnections(
  locationId: string,
  memberChamberId?: string,
): WorldConnection[] {
  const adjacent = WORLD_CONNECTIONS.filter(
    (connection) =>
      connection.from === locationId ||
      (connection.twoWay && connection.to === locationId),
  );

  if (memberChamberId && isMemberChamberId(memberChamberId)) {
    const chamberConnection: WorldConnection = {
      id: `BASEMENT_TO_MEMBER_CHAMBER_${memberChamberId.slice("MEMBER_CHAMBER:".length)}`,
      from: "BASEMENT_MAIN_CORRIDOR",
      to: memberChamberId,
      doorId: `DOOR_MEMBER_CHAMBER_${memberChamberId.slice("MEMBER_CHAMBER:".length)}`,
      movement: "DOOR",
      transition: "BOTH",
      twoWay: true,
    };
    if (
      locationId === chamberConnection.from ||
      locationId === chamberConnection.to
    ) adjacent.push(chamberConnection);
  }

  return adjacent;
}

/**
 * Client-side route planning only. The callback can filter destinations for
 * presentation, but the server must independently authorize every traversal.
 */
export function findWorldRoute(
  startId: string,
  destinationId: string,
  canPreviewDestination: (locationId: string) => boolean,
): string[] | null {
  const memberChamberId = [startId, destinationId].find(isMemberChamberId);
  const isKnown = (id: string) => knownLocationIds.has(id) || isMemberChamberId(id);
  if (!isKnown(startId) || !isKnown(destinationId)) return null;
  if (startId === destinationId) return [startId];

  const queue: string[][] = [[startId]];
  const visited = new Set<string>([startId]);

  while (queue.length > 0) {
    const path = queue.shift();
    if (!path) continue;
    const current = path[path.length - 1];

    for (const edge of getAdjacentConnections(current, memberChamberId)) {
      const next = edge.from === current ? edge.to : edge.from;
      if (visited.has(next) || !canPreviewDestination(next)) continue;
      const nextPath = [...path, next];
      if (next === destinationId) return nextPath;
      visited.add(next);
      queue.push(nextPath);
    }
  }

  return null;
}

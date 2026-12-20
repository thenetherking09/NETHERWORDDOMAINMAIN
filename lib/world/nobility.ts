export type RankCode =
  | "commoner"
  | "baron"
  | "viscount"
  | "count"
  | "marquis"
  | "duke"
  | "king"
  | "emperor";

export type TitleGender = "male" | "female" | "neutral";
export type RankChallengeMode =
  | "OFF"
  | "EMPEROR_ONLY"
  | "APPROVAL_REQUIRED"
  | "AUTOMATIC";

export interface NobilityRank {
  code: RankCode;
  order: number;
  masculineTitle: string;
  feminineTitle: string;
  floor: "FIRST" | "SECOND" | "THIRD";
  maleInitialCapacity: number | null;
  femaleCapacityConfigurable: true;
  sovereign: boolean;
}

export const NOBILITY_HIERARCHY: readonly NobilityRank[] = [
  {
    code: "emperor",
    order: 1,
    masculineTitle: "Emperor",
    feminineTitle: "Empress",
    floor: "THIRD",
    maleInitialCapacity: 1,
    femaleCapacityConfigurable: true,
    sovereign: true,
  },
  {
    code: "king",
    order: 2,
    masculineTitle: "King",
    feminineTitle: "Queen",
    floor: "SECOND",
    maleInitialCapacity: 100,
    femaleCapacityConfigurable: true,
    sovereign: false,
  },
  {
    code: "duke",
    order: 3,
    masculineTitle: "Duke",
    feminineTitle: "Duchess",
    floor: "SECOND",
    maleInitialCapacity: 250,
    femaleCapacityConfigurable: true,
    sovereign: false,
  },
  {
    code: "marquis",
    order: 4,
    masculineTitle: "Marquis",
    feminineTitle: "Marchioness",
    floor: "SECOND",
    maleInitialCapacity: 500,
    femaleCapacityConfigurable: true,
    sovereign: false,
  },
  {
    code: "count",
    order: 5,
    masculineTitle: "Count",
    feminineTitle: "Countess",
    floor: "FIRST",
    maleInitialCapacity: 1_000,
    femaleCapacityConfigurable: true,
    sovereign: false,
  },
  {
    code: "viscount",
    order: 6,
    masculineTitle: "Viscount",
    feminineTitle: "Viscountess",
    floor: "FIRST",
    maleInitialCapacity: 2_500,
    femaleCapacityConfigurable: true,
    sovereign: false,
  },
  {
    code: "baron",
    order: 7,
    masculineTitle: "Baron",
    feminineTitle: "Baroness",
    floor: "FIRST",
    maleInitialCapacity: 5_000,
    femaleCapacityConfigurable: true,
    sovereign: false,
  },
  {
    code: "commoner",
    order: 8,
    masculineTitle: "Commoner",
    feminineTitle: "Commoner",
    floor: "FIRST",
    maleInitialCapacity: null,
    femaleCapacityConfigurable: true,
    sovereign: false,
  },
] as const;

export const DEFAULT_RANK_CHALLENGE_MODE: RankChallengeMode = "OFF";

export const ADMIN_PERMISSIONS = [
  "ADMIN_USERS",
  "ADMIN_GALLERY",
  "ADMIN_ORACLE",
  "ADMIN_COMMUNITY",
  "ADMIN_CHAMBERS",
  "ADMIN_BROADCAST",
  "ADMIN_STATISTICS",
  "ADMIN_MODERATION",
  "ADMIN_SYSTEM",
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export const EMPEROR_SIGNET = "NETHERWORLD DOMAIN EMPEROR";

export function getRank(code: RankCode): NobilityRank {
  const rank = NOBILITY_HIERARCHY.find((item) => item.code === code);
  if (!rank) throw new Error(`Unknown nobility rank: ${code}`);
  return rank;
}

export function getTitle(code: RankCode, gender: TitleGender): string {
  const rank = getRank(code);
  if (gender === "male") return rank.masculineTitle;
  if (gender === "female") return rank.feminineTitle;
  return rank.code === "commoner" ? "Commoner" : rank.masculineTitle;
}

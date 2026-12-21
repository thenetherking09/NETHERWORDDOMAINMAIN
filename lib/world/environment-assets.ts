/**
 * Canonical asset manifest for the Netherworld Castle environment renderer.
 *
 * Environment files are authored in Blender (or an equivalent DCC tool) and
 * exported as optimized GLB files. Do not replace these paths with procedural
 * primitive-built rooms. A room remains on the legacy renderer until its GLB
 * has been created, reviewed, and committed.
 */

export type CastleEnvironmentAsset = {
  id: string;
  path: string;
  floor: "BASEMENT" | "FIRST" | "SECOND" | "THIRD";
  status: "planned" | "in_review" | "ready";
  description: string;
  mobilePath?: string;
};

export const CASTLE_ENVIRONMENT_ASSETS = {
  grandHall: {
    id: "grand-hall",
    path: "/assets/castle/environments/first-grand-hall.glb",
    floor: "FIRST",
    status: "planned",
    description: "The principal Gothic reception hall and first production environment.",
  },
  chamberOfSouls: {
    id: "chamber-of-souls",
    path: "/assets/castle/environments/basement-chamber-of-souls.glb",
    floor: "BASEMENT",
    status: "planned",
    description: "A private, intimate stone chamber with restrained personal details.",
  },
  galleryConcourse: {
    id: "gallery-concourse",
    path: "/assets/castle/environments/second-gallery-concourse.glb",
    floor: "SECOND",
    status: "planned",
    description: "The architectural spine connecting the ten permanent gallery corridors.",
  },
  imperialSanctum: {
    id: "imperial-sanctum",
    path: "/assets/castle/environments/third-imperial-sanctum.glb",
    floor: "THIRD",
    status: "planned",
    description: "The sovereign environment: monumental, exclusive, and architecturally distinct.",
  },
} as const satisfies Record<string, CastleEnvironmentAsset>;

export type CastleEnvironmentAssetKey = keyof typeof CASTLE_ENVIRONMENT_ASSETS;

export function getCastleEnvironmentAsset(
  key: CastleEnvironmentAssetKey,
): CastleEnvironmentAsset {
  return CASTLE_ENVIRONMENT_ASSETS[key];
}

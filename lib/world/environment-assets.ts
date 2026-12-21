/**
 * Canonical asset manifest for the Netherworld Castle environment renderer.
 *
 * Environment files are authored in Blender (or an equivalent DCC tool) and
 * exported as optimized GLB files. Do not replace these paths with procedural
 * primitive-built rooms. A room remains on the legacy renderer until its GLB
 * has been created, reviewed, and committed.
 */

export type EnvironmentSource = {
  name: string;
  url: string;
  creator: string;
  license: "CC0-1.0" | "CC-BY-4.0";
  intendedUse: string;
  integrationStatus: "candidate" | "downloaded" | "reviewed" | "integrated";
  attribution?: string;
};

export const GRAND_HALL_ASSET_SOURCES: readonly EnvironmentSource[] = [
  {
    name: "Gothic Architectural Structures",
    url: "https://sketchfab.com/3d-models/gothic-architectural-structures-affc5b590531447788aafc23a011154c",
    creator: "Samuel F. Angrick-Johanns (Oneironauticus)",
    license: "CC-BY-4.0",
    intendedUse: "Archways and columns as modular architectural details in the Grand Hall.",
    integrationStatus: "candidate",
    attribution: "Gothic Architectural Structures by Samuel F. Angrick-Johanns (Oneironauticus), licensed CC BY.",
  },
  {
    name: "Gothic Cathedral",
    url: "https://sketchfab.com/3d-models/gothic-cathedral-8b8f08c852e949ecba39ca0dd29448f0",
    creator: "Gnemegorl",
    license: "CC-BY-4.0",
    intendedUse: "Architectural reference and possible source of modular Gothic details after topology and scale review.",
    integrationStatus: "candidate",
    attribution: "Gothic Cathedral by Gnemegorl, licensed CC BY.",
  },
  {
    name: "Modular Fort 01",
    url: "https://polyhaven.com/a/modular_fort_01",
    creator: "Rico Cilliers",
    license: "CC0-1.0",
    intendedUse: "Exterior gate, weathered stonework and fortress modules; not a Grand Hall interior asset.",
    integrationStatus: "candidate",
  },
] as const;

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

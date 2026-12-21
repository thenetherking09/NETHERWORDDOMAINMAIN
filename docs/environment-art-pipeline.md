# Netherworld Castle — Environment Art Pipeline

## Direction

The castle's spatial environments are authored 3D scenes, not rooms assembled from runtime boxes, cylinders, cones, or repeated primitive arches. Three.js / React Three Fiber remains the browser renderer and interaction layer. Blender (or an equivalent digital content creation tool) is the environment-authoring layer.

The existing React application, Supabase authorization, room routing, resident guides, and movement preferences remain independent of the art pipeline.

## Production order

1. **Grand Hall vertical slice** — one complete, representative, production-quality environment. Do not mass-produce all floors before this scene passes review.
2. Basement Chamber of Souls.
3. Second Floor Gallery Concourse, then the ten gallery corridors as distinct exhibits within one coherent architectural wing.
4. Third Floor Imperial Sanctum.
5. Remaining noble chambers and supporting rooms, reusing modular architectural kits without making every room look identical.

## Asset delivery

- Runtime format: GLB (glTF 2.0 binary).
- Coordinate convention: Y-up; meters; consistent real-world scale.
- Apply transforms; use named, meaningful mesh and material names.
- Separate major architectural modules where it helps streaming, culling, or interaction.
- Keep collision geometry simple and separate from visual meshes.
- Use PBR materials with base color, normal, roughness, and metallic maps where useful.
- Prefer baked ambient occlusion and baked/static lighting for expensive indirect detail; retain dynamic lights for torches and important interactive sources.
- Use compressed textures and geometry where the build pipeline supports them.
- Provide a desktop asset and, where needed, a reduced mobile variant.
- No copyrighted game assets, ripped Skyrim assets, or assets without a clear license.
- Record each asset's author/source, license, attribution requirement, and modifications.

## Visual acceptance gate

The Grand Hall is not ready merely because a GLB loads. Review it in the actual production browser at desktop and mobile sizes for:

- convincing scale, silhouette, architectural rhythm, and spatial depth;
- detailed stone, aged timber, iron, bronze, stained glass, and believable wear;
- coherent Gothic architecture (vaults, piers, ribs, tracery, door surrounds);
- restrained cinematic lighting, readable navigation, and stable frame rate;
- accessible interaction, reduced-motion behavior, and touch navigation;
- no visible primitive placeholder geometry in the approved production view.

## Runtime integration

`lib/world/environment-assets.ts` is the canonical asset registry. A scene is switched from the legacy renderer only after its registered GLB exists and passes review. Missing or failed assets must produce a clear, intentional fallback—not a silent claim that the room is using the new art direction.

## Current state

The asset registry is established. The repository does not yet contain approved castle environment GLBs. The current `Scene3D.tsx` is still the legacy primitive-based scene and must be treated as a temporary renderer until the Grand Hall asset is delivered.

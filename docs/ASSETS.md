# TrailForge assets

All runtime resources are local. There is no music.

## Current vegetation

- User-provided `public/models/tree/tree_animate.glb`: **Tree Animate**, RandyGF, CC BY 4.0. Source and attribution are retained in the GLB metadata and `public/licenses/Vegetation.txt`.
- User-provided `public/models/grass/grass.glb`: **Grass**, Somersby, CC BY-NC 4.0 (noncommercial). Source and attribution are retained in the GLB metadata and `public/licenses/Vegetation.txt`.
- `forest.glb` and `cover.glb` beside those sources are optimized derivatives used at runtime. Three tree variants retain full near geometry with simplified medium/far LODs. Grass LODs retain complete authored cards at reduced densities. Materials retain source color textures; obsolete specular/gloss maps and morph animation data are omitted. Tree materials share one runtime atlas.
- Optional regeneration: `node tools/optimize-vegetation.mjs` uses the meshoptimizer package already supplied by the development dependencies. Normal builds use the checked-in derivatives and require no conversion step.

## Current vehicle and PBR assets

- `public/models/vehicles/player-vehicle.glb` is the user-supplied **Jeep Wrangler Rubicon 4xe (2024)** by geyges. Its embedded metadata identifies the [Sketchfab source](https://sketchfab.com/3d-models/jeep-wrangler-rubicon-4xe-2024-adb95fac0f624ba7aae815ae63da571a) and Sketchfab Standard license. It is not an original procedural TrailForge asset or CC0. The integration preserves the supplied textures and geometry; source GLB bytes are unchanged by this work.
- `public/assets/pbr/` contains 1K JPEG albedo, OpenGL normal, roughness and AO maps from Poly Haven: [Asphalt 02](https://polyhaven.com/a/asphalt_02), [Concrete Wall 006](https://polyhaven.com/a/concrete_wall_006), and [Forest Ground 04](https://polyhaven.com/a/forest_ground_04). These are CC0; authors and license links are in `public/licenses/Poly-Haven.txt`.
- PBR maps use sRGB only for albedo. Data maps remain linear. Low uploads 512px maps; Medium/High upload 1K environment maps. Vehicle maps are capped at 512/1024/2048px respectively, retaining original source images for quality changes.
- The imported cabin replaces the former procedural cabin, hands and mirror assembly. Pedestrians remain original shared, articulated project geometry, with revised gait and turning.

The following sections record the original asset history; references to a fictional SUV and procedural cabin describe the replaced implementation.

- The menu key art in public/assets/menu.png and terrain sheet in public/assets/earth.png were generated for this project with OpenAI image generation. The former generated foliage atlas has been removed. These generated works have no claimed CC0 designation.
- The mountain emblem in public/assets/mark.svg, SUV geometry and paint, terrain, scene layout, sign lettering, particles, environment lighting and Web Audio synthesis are original project work. The SUV is fictional and unbranded.
- Barlow Condensed by the Barlow Project Authors and Inter by the Inter Project Authors are bundled via @fontsource. Both use the SIL Open Font License 1.1. See public/licenses/Barlow.txt and public/licenses/Inter.txt.
- Lucide interface icons come from the lucide npm package under ISC and the applicable MIT terms for Feather derivatives. See public/licenses/Lucide.txt.
- Three.js and its examples modules use MIT. See public/licenses/Three.txt. Rapier 3D via @dimforge/rapier3d-compat uses Apache 2.0. See public/licenses/Rapier-Apache-2.0.txt. These licenses are copied to the production directory by Vite.

Package sources and integrity hashes are recorded in package-lock.json. Runtime license information was checked against the installed packages.

The expedition body, smoked-glass shader, course geometry, structures, road network and map rendering are project-specific procedural work. The panorama now reuses the supplied tree GLB's lowest LOD. See public/licenses/THIRD_PARTY_NOTICES.txt for the distributed notice index.

## Installed distribution audit

| Package | Locked version | Shipped use | Notice |
|---|---|---|---|
| three | 0.180.0 | Renderer, materials, geometry and example utilities | MIT |
| @dimforge/rapier3d-compat | 0.19.0 | Vehicle physics with WebAssembly embedded in the compatibility bundle | Apache-2.0 |
| lucide | 1.96.0 | Interface icons including Feather derivatives | ISC and MIT |
| @fontsource/barlow-condensed | 6.0.1 | Latin 700 and italic 900 | OFL-1.1 |
| @fontsource/inter | 6.0.1 | Latin 500 | OFL-1.1 |

The cabin geometry, glove sections, animations, dashboard graphics and windshield effects are procedural project work. No external character, motion, sound or model files are loaded. The project art provenance above follows the original asset record. The five notice texts and index ship under licenses/ in the static build. These notices apply only to their respective components.

Development tooling includes TypeScript 5.9.3 and Playwright 1.66.1 under Apache-2.0, plus Vite 6.4.6, Prettier 3.10.3 and @types/three 0.180.0 under MIT. The nested Rapier 0.12 package belongs to the Three type definitions. The game imports the root compatibility package. See package-lock.json for resolved transitive and platform dependencies. The installed tree also contains ISC, BSD-3-Clause and MIT tooling. Run node tests/distribution.mjs after building to verify the public files and package metadata.

## Valley expansion

The town structures, roadside graphics, rural terrain, additional vegetation geometry, traffic vehicles, articulated characters and movement paths are original procedural assets. The landscape reuses the local earth and foliage atlases. Vehicle ambience and waterfall noise reuse the Web Audio oscillators and noise buffer. No new packages, downloaded media, mapping APIs or additional licenses are required.

## Highland Pass and current engine audio

Highland Pass reuses the existing terrain, vegetation, mud and rock materials. Signs, fences and distant mountain geometry are procedural project assets. No new media was downloaded. The earlier six recorded car-engine loops by domasx2 have been restored from Git; the Wrangler and construction-vehicle excerpts were removed. See `public/licenses/Engine-Audio.txt` for source attribution and runtime processing. Earlier statements about synthesis-only audio describe project history, not the current recorded engine implementation.

# TrailForge assets

All runtime resources are local. There is no music.

- The menu key art in public/assets/menu.png and the foliage and terrain sheets in public/assets/plants.png and public/assets/earth.png were generated for this project with OpenAI image generation. No third-party reference files or commercial game assets were supplied. These are generated works, without a claimed CC0 designation.
- The mountain emblem in public/assets/mark.svg, SUV geometry and paint, terrain, scene layout, sign lettering, particles, environment lighting and Web Audio synthesis are original project work. The SUV is fictional and unbranded.
- Barlow Condensed by the Barlow Project Authors and Inter by the Inter Project Authors are bundled via @fontsource. Both use the SIL Open Font License 1.1. See public/licenses/Barlow.txt and public/licenses/Inter.txt.
- Lucide interface icons come from the lucide npm package under ISC and the applicable MIT terms for Feather derivatives. See public/licenses/Lucide.txt.
- Three.js and its examples modules use MIT. See public/licenses/Three.txt. Rapier 3D via @dimforge/rapier3d-compat uses Apache 2.0. See public/licenses/Rapier-Apache-2.0.txt. These licenses are copied to the production directory by Vite.

Package sources and integrity hashes are recorded in package-lock.json. Runtime license information was checked against the installed packages.

The expedition body, smoked-glass shader, course geometry, structures, road network and map rendering are project-specific procedural work. The panorama reuses the local plant atlas. No new third-party media was added. See public/licenses/THIRD_PARTY_NOTICES.txt for the distributed notice index.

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

# TrailForge — implementation and verification

Existing project and package version 1.0.0 retained. No backend, multiplayer, new runtime dependencies or replacement game.

## Handling

The flat-pad regression reproduced full dry-steering rollovers at 12, 22 and 32 m/s. The original centre of mass was at chassis origin, roll inertia was 970 kg m², dry asphalt grip was 1.14, and the steering envelope permitted lateral accelerations above the supported SUV's comfortable cornering range. Contact-patch tyre forces transferred weight until the inside wheels unloaded; there was no axle anti-roll coupling. Wet grip did not reproduce the same rollovers. The fixed 120 Hz timestep was already appropriate and is preserved. No evidence required changing the chassis dimensions or locking rotation.

Changes: centre of mass lowered 0.18 m; principal inertias 3500/3800/1450 kg m²; asphalt grip 0.92, concrete 0.94; 2.88 m wheelbase steering envelope with a 6.2 m/s² design cornering demand; exponential steering response; stronger rebound damping; independent 9/7.2 kN/m front/rear anti-roll coupling limited to 40% of the lighter wheel load. Low range reduces coupling to 38% for articulation. Existing suspension travel, wheel positions, friction circle, surface traction, gear ratios and 4WD remain.

`tests/stability.mjs` covers four starting speeds, wet/dry conditions and 30/60/144 Hz render schedules with fixed physics steps: 24 cases. Before, minimum body-up Y reached -0.348; afterward all are at least 0.999. A tilted airborne landing still rotates past 90 degrees. These are controlled regressions, not proof against every collision or terrain condition. Existing route tests cover mud, clay, gravel, rocks, water, bridges and extreme forest trails.

## Vehicle appearance and audio

- Removed the explicit forest sampler, glass canopy shader and tree-painted reflection panorama. Smoked privacy glass now uses a neutral sky gradient and restrained Fresnel tint; the cockpit retains its separate clear windshield/rain system.
- Existing hatch, coach, motorcycle, cargo, utility and delivery categories retained. Shaped body profiles include open arches, tapered cabins, bonnet edges, door seams/handles, mirror housings, grilles, lens housings, rounded tyres and rim spokes. Coaches have a fictional Fernline route display, divided windows, entrance and rooftop equipment. Cargo vehicles have tandem rear axles. Motorcycle seating and arm posture were corrected to meet the seat and handlebars; helmet, forks and turn lean remain.
- Geometry is shared by category/paint template within existing object pools. Shared PBR finishes distinguish body/glass and tyres. Distant silhouettes omit drivers and wheel animation; medium-distance wheel animation is throttled to 12 Hz. Existing lights, signals, traffic and collisions remain.
- B holds a persistent 370/440 Hz procedural dual-tone horn with smoothed attack/release. Repeats do not allocate voices. Release, map, pause, reset, focus loss and session exit stop it. Master/engine settings and cockpit attenuation apply. Nearby NPC horn cues have cooldown, distance level, stereo direction and lower coach/truck pitch. H remains headlights.

## Mountain and map

Five named bends: Canopy Gate, Rock Cutting, Tea Terrace, Wet Rock and Valley View. Unequal elliptical turns and sweeping traverses replace the nine-bend configuration. The climb is **2,586.10 m in 3D**, **2,568.41 m in plan**, rising **302 m** from the pass entrance to the summit. The complete pass including its summit-to-forest connector is approximately **2.80 km**. The unchanged town and forest gates retain their original coordinates.

The third bend uses pale concrete with joints and a paved apron. Fern & Kettle has a sloped shelter, counter, glasses/kettle, seating, lighting and two parked motorcycles plus one car. Existing pedestrians continue to visit roadside bays. The last viewpoint has an open sightline and parking apron. Walls are selective rather than continuous around every turn. Mountain vegetation candidates reduced from 11,300 to 7,800; the original forest challenges and footprint are preserved.

The unsupported waterfall and its shader/audio were removed; the location is now a compact wet-rock cutting. No water falls across the road.

Rendering, road detection, terrain, traffic, GPS, recovery and numbering share the road survey. Automated 2WD journeys complete all five bends uphill and downhill, including with traffic; all six vehicle categories are encountered. Traffic checks report zero overlaps and zero lane positions outside the road in their tested simulation.

The full map uses a portrait survey panel, decorative noninteractive contours, fading edges, cached smoothed terrain relief, distinct concrete colouring and existing route information. Uniform coordinate scaling is preserved. Zoom, dragging, waypoints, clearing, GPS, rerouting, heading, scale and keyboard controls remain. Browser layout checks pass at 1280×720 through 3840×2160.

The fictional road draws inspiration from the forested cuttings, retaining walls and valley openings described and pictured by [Kerala Tourism](https://www.keralatourism.org/destination/thamarassery-churam-unique/715/) and [DTPC Kozhikode](https://www.dtpckozhikode.com/destination/thamarassery-ghat). No reference imagery was copied into the assets. The four screenshots mentioned in the brief were not attached; actual local gameplay screenshots were inspected instead.

## Verification and delivery

Run `npm test`, `npm run test:valley`, `npm run test:polish`, `node tests/navigation-check.mjs`, `node tests/regions.mjs --profile`, and `npm run build`. Browser scripts use desktop Chrome. The navigation/benchmark scripts expect the local server at port 4173. Test observers are injected by their private Vite servers, not shipped in the game runtime.

Removed obsolete waterfall drawing/audio, forest reflection shader/texture, nine-bend configuration/labels, replaced NPC body and flat windshield generation, and an overridden map CSS rule. TypeScript checks unused locals/parameters. All package dependencies remain in use; none were removed speculatively. Essential textures, fonts and third-party notices are retained.

Older HUD/source/static ZIPs were inspected: assets matched current counterparts by SHA-256, source paths map to the current reorganized project, and other differences were obsolete bundles/screenshots. They are replaced by one `TrailForge.zip`. The deliverable excludes node_modules, dist, screenshots, reports, caches, local secrets and archives. Installation/build validation uses a fresh extraction.

Limitations: procedural traffic and billboard vegetation remain visibly simplified, especially at distance; glass reflects a neutral sky rather than local buildings; the map relief is cartographic and smoothed; horn timbre has not been subjectively auditioned on external speakers. No integrated-GPU hardware was tested, and browser regressions cannot certify every possible severe collision, cliff trajectory or long-duration memory condition. See PERFORMANCE.md for actual measurements.

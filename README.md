# TrailForge

Explore the fictional Ember Range in a single-player expedition 4×4. The 896 m × 2,944 m world has 12 paved routes and 21 highland routes, four fords, three bridges, a test yard and seven timed challenges. All gameplay runs locally in a WebGL 2 browser.

Start beside the Cedar Vale garage. Drive on the left. Open Tab and choose North Gate for the full town-to-forest route. The high road climbs five distinctive numbered bends over a 2.59 km climb. Morning, afternoon, evening and night are independent of the weather setting.

## Play on Windows

Install Node.js 24 LTS and a recent hardware-accelerated Chrome or Edge. Extract the ZIP into a folder. Open PowerShell in that folder and run the following.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open the local address Vite prints, normally http://localhost:5173/. Choose Play. Use W to accelerate, A and D to steer and S to slow down. Press V for the cockpit. Hold the right mouse button to look around. Press Tab to view the map and click to mark a destination. Press Escape to pause. See [CONTROLS.md](docs/CONTROLS.md) for shifting, recovery and camera controls.

On macOS, Linux or Windows Command Prompt, use npm in place of npm.cmd. The first install requires npm registry access. Use npm ci for a locked installation.

## Build and deploy

```sh
npm run build
npm run preview
```

The build type-checks the project, bundles the game and writes dist/. Preview normally opens a server at http://localhost:4173/. Serve the contents of dist/ over HTTP. Opening index.html from the filesystem can block modules and texture loading.

For Vercel, import the project as Vite, use npm run build and select dist as the output directory. Any static host can serve the same files. No API, environment variables, authentication or runtime network services are required. Keep licenses/ alongside the production assets.

## How it works

- src/main.ts manages startup, preferences, keyboard and mouse input, menu state and the fixed-step accumulator. src/ui/style.css handles the interface. src/ui/hud.ts and src/ui/hud.css display live instruments using the controls in src/input/bindings.ts.
- src/vehicle/drive.ts controls a 2,080 kg Rapier rigid body at 120 Hz. Four ray contacts apply damped spring and friction impulses. Gearing, transfer range, surface, speed, braking and driven axles affect the force budget. Tune the mass, ratios, spring and damper constants here.
- src/world/network.ts defines road centerlines and junctions. src/world/structures.ts supplies shared visual and collision dimensions for obstacles. src/world/map.ts defines terrain heights, drainage and surface rules. src/world/obstacles.ts streams deterministic collider groups around the car. src/world/world.ts renders matching terrain chunks, instanced vegetation, rock formations, signs and water.
- src/vehicle/suv.ts assembles and batches the model in memory. src/rendering/view.ts interpolates body poses, animates the wheels, handles camera clearance and controls lighting, weather, render quality, particles and tyre prints. Quality choices are in view.ts and world.ts. Physics is shared across presets.
- src/navigation/atlas.ts uses the original heightfield and the world generator’s actual instance transforms to cache a shaded map. src/navigation/gps.ts uses A* and distance along sampled roads. src/navigation/navigation.ts projects the SUV, spawn and waypoint into both map views. North is negative Z.
- src/audio/audio.ts synthesizes engine and environment sounds after user interaction. Preferences are stored under the trailforge key in localStorage.

- src/cockpit/ contains the interior, articulated driver, live cluster, rain simulation and shared rear camera. The cockpit uses the interpolated vehicle transform. src/vehicle/recovery.ts validates the recovery history and nearby fallback positions.

## Valley systems

- The original 896 m square forest stays at its original coordinates. The second heightfield runs south from Z = 448 to Z = 2496. One Rapier world uses both fields. Town altitude is the display datum, corresponding to simulation Y = −296. The summit is at simulation Y = 14.
- src/world/valley.ts supplies the shared road survey for terrain grading, rendering, routing and lane following. The town grid has ten streets. Orchard Road and Valley Pass provide the only northbound connection to the forest. Adjacent hairpins cannot join just because they are close on the map.
- src/world/infrastructure.ts defines modular scenery and solid obstacles. src/world/district.ts renders the terrain tiles, asphalt, instanced buildings, plants, signs and water. Assets are created locally. Geometry and physics remain continuous through the forest boundary.
- src/traffic/traffic.ts handles lane progress, speed planning, the intersection clock, vehicle queues and nearby kinematic bodies. src/traffic/fleet.ts draws pooled vehicle models and signals. src/traffic/people.ts poses pedestrian joints in shared instance buffers. Signal lights and pedestrians use the same clock.
- Road surveys and collision descriptions are prepared at startup. Nearby terrain and vegetation buffers are prepared behind the loading screen; distant render chunks stream during travel. Rendering and active physics use distance limits. There is no remote tile service or per-region load screen.

## Manual transmission

Version 1.1.1 adds a five-speed H-pattern manual selector. Hold Left Shift, move the mouse deliberately along the H tracks through neutral, then release Shift to engage. The integrated speedometer selector uses relative movement, a dead zone and detents; reverse needs an extra push. Controls are available through K or the compact speedometer button. The selector opens the clutch while held, blocks unsafe direction changes and over-rev shifts, and animates the cockpit lever and hand. Automatic mode retains six forward ratios. Run `npm run test:shifter` for browser interaction checks.

## Current improvements

The existing 1.1.1 project now includes progressive steering, axle anti-roll, neutral smoked glass, shaped pooled traffic models, five mountain bends, a concrete tea terrace, an open viewpoint, a contour map and a hold-to-sound H-key horn. The unsupported waterfall was removed. See [IMPROVEMENTS.md](docs/IMPROVEMENTS.md) for verification and limitations.

## Test

Run npm run test:valley for the intersection tests and both GPS drives in 2WD with traffic. The route follower uses accelerator, brake and steering inputs at the simulation timestep. Run node tests/regions.mjs --profile for the regional browser samples. That script places the SUV at each test site to isolate local rendering cost. The placement hook exists only on the test server.

Run npm run test:polish for horn lifecycle and regional screenshots. Run npm test with Node 24 for driving assertions and automated route traversals with terrain and obstacle collision. With npm run preview running at port 4173 and desktop Google Chrome installed, run node tests/check.mjs to exercise menus, driving and display modes and record JPEG screenshots. Run node tests/hud-check.mjs for vehicle indicators, notifications and layout checks from 720p to 4K. Run node tests/navigation-check.mjs for right-button capture, map interaction, camera shots, focus handling and layout. Run node tests/benchmark.mjs for a 30-second High preset sample. Add --inside for the cockpit run. Enable Show FPS in Settings for the lightweight counter. Run node tests/performance.mjs for test-only rendering measurements.

Run node --experimental-strip-types tests/trail-test.mjs to drive the additional trails and node --experimental-strip-types tests/gps-test.mjs to verify routing and checkpoint order. Run node --experimental-strip-types tests/field-check.mjs --stress for browser inspections and repeated streaming passes with a temporary development server.

Run node tests/field-check.mjs --cabin for camera switching, recovery after a forced rollover, restart confirmation and rain across all presets. Screenshots go to artifacts/ and are excluded from distribution. Run node tests/distribution.mjs after building for file and license checks.

See [PERFORMANCE.md](docs/PERFORMANCE.md) for measurements and limitations and [ASSETS.md](docs/ASSETS.md) for credits.

# TrailForge v1 test report

## Cockpit and recovery · 1.0.0

Thirty-second Chrome tests at 1920 × 1080, High, sunny, RTX 3050 Laptop GPU. Each run followed five cycles of acceleration, braking and restart from spawn. The new runs include the confirmation click. Warm renderer snapshots describe the primary view. Separate mirror and shadow passes are excluded from scene counts and included in frame timing.

| View | Average FPS | p95 ms | p99 ms | Longest ms | Draws | Triangles | Geometries | Textures |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Previous chase | 59.80 | 16.8 | 17.0 | 83.4 | 194 | 264,598 | 125 | 17 |
| Updated chase | 59.86 | 16.8 | 16.9 | 83.3 | 198 | 264,598 | 184 | 21 |
| Cockpit | 59.36 | 16.8 | 16.9 | 199.9 | 193 | 162,690 | 184 | 21 |

These refresh-limited runs show a small average difference and an isolated long interval in the cockpit. The cause of that interval was not isolated. The cabin is prepared during loading to reduce first-use stutter. The GPU retains its resources between switches. A 24-toggle browser test after driving and restarting held at 234 geometries and 21 textures. This short test does not establish long-term memory behavior.

The driver uses procedural glove geometry and two-link arm posing. Large steering movements use alternating regrips. Rapid manual input can blend intermediate gear positions. Low uses a rear mirror only. Medium and High also show side crops of the same rear pass. The single camera cannot provide independent parallax or show nearby side blind spots. Mirror target widths are 256, 384 and 576 pixels with refresh caps of 4, 8 and 12 Hz. Windshield moisture uses a small, periodically updated texture.

Automated browser checks covered a forced rollover after approximately 59 m, keyboard and pause recovery with active navigation, restart cancellation and confirmation, gear changes, driver view, wet forest driving and all three quality levels. Separate simulations verified all three bridge decks, all routes and gate order. The production payload contains 16 files. No long-duration, mobile or non-Chromium performance claims are made.

## Earlier expedition vehicle and expanded trails · 1.0.0

Chrome, RTX 3050 Laptop GPU, High, 1920 × 1080. Each 30-second benchmark.mjs run uses five cycles of acceleration, braking and restart from spawn. Scene counts are warm snapshots.

| Stage | Average FPS | p95 ms | p99 ms | Longest ms | Draw calls | Triangles | Textures |
|---|---:|---:|---:|---:|---:|---:|---:|
| Before | 59.80 | 16.8 | 16.9 | 83.3 | 241 | 242,444 | 36 |
| Environment batching | 59.80 | 16.8 | 17.0 | 83.4 | 188 | 241,214 | 15 |
| Finished | 59.80 | 16.8 | 16.9 | 83.3 | 194 | 264,598 | 17 |

Frame rates were refresh limited. The finished scene draws more triangles and uses fewer draw calls and textures. This test covers only the opening stretch.

Four field-check.mjs stress passes relocated the vehicle between distant sites and launched it at 24 m/s along the starting trail. After collection the JS heap ranged from 26.55 to 27.42 MB, with 288 geometries and 17 textures on each return. A longer session could uncover other issues. Browser smoke tests exercised all quality presets and weather options. No browser errors were observed. Rapier reports a startup deprecation warning.

Automated drives covered all three original routes and 18 added sections in dry conditions. The seven timed courses had simulated gate checks. The center bridge now measures 370 m by road. The Node routing test averaged 0.156 ms per query over 300 queries. Browser tests included 40 successive map selections. Dashed access legs do not check obstacles.

## Earlier measurements for the camera, SUV and navigation update · 1.0.0

Matched 30-second High runs in headless Chrome at 1920 × 1080 on the RTX 3050 Laptop GPU used benchmark.mjs with five acceleration, brake and restart cycles. The original HUD build averaged 59.76 FPS. The updated build averaged 59.80 FPS over 1,794 intervals. Both had a 16.8 ms 95th percentile and an 83.4 ms longest interval. The difference in average is within measurement noise. The new warm scene used 241 draws, 242,444 triangles and 36 textures compared with 222 draws, 185,216 triangles and 32 textures. The static production directory now totals 13,655,684 bytes.

The navigation and HUD checks passed at 1280 × 720, 1366 × 768, 1920 × 1080, 2560 × 1440 and 3840 × 2160. These are layout checks. No 4K FPS claim is implied. The tests exercised repeated right drags, release outside the canvas, focus, pause, visibility changes, orbit during driving, map pan, zoom, centering, fit, waypoint placement and removal, and manual shifting. At spawn the center bridge waypoint measured 334 m. The original driving and route tests passed. Chrome was automated using Playwright. Native operating system mouse capture and other browsers need real-device checks.

Reflections use a cached forest panorama at preset-dependent resolution. Rain changes the glass and body finish. The low preset uses simpler paint and drops some shadow detail. The chart uses the seeded vegetation, elevations and trail functions. Symbols and trail widths are generalized for legibility. Waypoints are direct bearings only.

## Earlier measurements on Windows

The production build ran locally in headless Google Chrome via Playwright. WebGL reported ANGLE, NVIDIA GeForce RTX 3050 Laptop GPU, Direct3D 11. Video memory capacity was not verified. Frame rates below use requestAnimationFrame timestamps. They measure browser frame delivery including the display cadence, not isolated GPU render time.

| Preset and scene | Browser size | Drawing buffer | Average FPS | 95th percentile interval |
| --- | --- | --- | --- | --- |
| Low, sunny spawn | 1366 × 768 | 928 × 522 | 60.0 | 16.8 ms |
| Medium, moving in rain | 1280 × 720 | 1280 × 720 | 60.0 | 16.8 ms |
| High, fog after recovery | 1920 × 1080 | 1920 × 1080 | 60.0 | 16.8 ms |

Each row sampled 120 frame intervals. Different scenes and camera views make these short smoke checks unsuitable for ranking the presets. The longer High test used a 1920 × 1080 drawing buffer in sunny weather with five acceleration, brake and restart cycles on the starting trail. It recorded 1,794 intervals in 30.001 s, averaging 59.80 FPS. The 95th percentile was 16.8 ms, the 99th was 17.1 ms and the longest was 116.7 ms. Occasional hitching is possible. The SUV reached about 65 km/h on each pass.

Before and after the repeated drive, Three.js reported 32 textures and one active dynamic body. Tracked geometries increased from 133 to 146 as more terrain and vegetation became visible. This short run does not establish long-session memory stability. The static build is 13,610,298 bytes before HTTP compression. Most of the transfer is the three original PNGs.

## Other checks

- TypeScript and the Vite production build passed. HTTP preview responded successfully. No missing assets or browser errors appeared in the final browser run. Rapier 0.19 emits an initialization deprecation warning inside its compatibility package.
- Browser smoke tests covered the menu, controls, credits, fullscreen, driving, drag orbit, camera cycling, lights, 2WD, range, manual transmission, pause, resume, restart, recovery, F3, all four weather choices, preset changes and persisted settings after reload. Screenshots were inspected. Web Audio ran with a nonzero output signal. Speaker listening and subjective mix quality remain unverified.
- Node checks exercised suspension contact, acceleration, auto shifts, wheel spin, steering, braking, reverse, handbrake, neutral, manual reverse, wet traction, low range and recovery. A scripted driver using the same input and collision code crossed all three routes south to north in dry weather. The two outer drives used 4WD low range. This covers the designed trail corridors, not every line across the terrain.

## Limits and next milestone

- Performance on integrated graphics, other GPUs, other browsers, elevated device pixel ratios, battery power and extended sessions remains unverified. The test does not certify a particular VRAM configuration or sustained 60 FPS everywhere.
- The menu uses original key art with subtle camera-like motion. The interactive SUV is procedurally built in Three.js. In-game detail differs from the menu illustration. Foliage uses intersecting textured planes, which can look flat or show seams near the camera. Rock and log colliders are approximations. Some scenery and signposts are decorative.
- The shared source textures are decoded at startup and downsampled for lower presets. Presets change GPU texture size, internal resolution, terrain detail, culling, foliage, particles and shadows. They share browser antialiasing. Environment reflections, ambient shading, water and dirt are approximations. There is no screen-space ambient occlusion, live reflection pass or deformable ground.
- The vehicle uses spring rays and a combined tyre force limit. Engine, slip, clutch and drivetrain behavior are simplified. Extreme cross slopes, high-speed impacts, wheel clipping, recovery under unusual obstacles and all-weather traversals need more testing. Far beyond the trails a recovery guard returns the vehicle from the outer ridge.
- Fullscreen requires browser permission and a user gesture. The game pauses on focus loss. Very slow frames cap physics catch-up to avoid runaway work. The initial graphics recommendation is a short first-drive measurement and may vary with startup load.

The recommended next milestone is a hardware and handling validation pass. Record long runs on integrated graphics and the RTX laptop across wet climbs, descents, rollovers and dense forest. Profile the longest frames and tune wheel contact, low-speed torque and near-camera foliage from those results before expanding the map.

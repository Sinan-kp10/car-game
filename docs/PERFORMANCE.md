# TrailForge performance verification ? 28 December 2026

Existing version 1.0.0. Chrome reported ANGLE / NVIDIA GeForce RTX 3050 Laptop GPU / Direct3D11. VRAM capacity was not queried. This is a refresh-limited browser run, not an integrated-GPU result.

## Comparable 1080p High driving runs

The existing benchmark uses five acceleration, braking and restart cycles from the Cedar Vale garage, with 30 seconds of requestAnimationFrame intervals. Sunny chase view, 1920?1080 framebuffer. Counters below are warm primary-view snapshots; frame time includes mirrors/shadows when applicable. Traffic timing can change the visible population.

| Measurement | Before | Updated |
|---|---:|---:|
| Average FPS | 59.63 | 59.33 |
| p95 frame time | 16.8 ms | 16.8 ms |
| p99 frame time | 16.9 ms | 16.9 ms |
| Longest interval | 116.7 ms | 133.5 ms |
| Warm draws | 307 | 284 |
| Warm triangles | 376634 | 383230 |
| Warm geometries | 283 | 255 |
| Warm textures | 24 | 23 |
| Warm physics bodies | 5 | 5 |
| Warm active traffic | 22 | 22 |
| End geometries | 392 | 325 |
| End textures | 31 | 36 |

No FPS improvement is claimed. Draw count is lower, triangle count slightly higher, and occasional stalls remain. The final pose/railing finishing changes were covered by regional and functional checks rather than another long benchmark. CPU regression tests ran during part of the updated benchmark; the small timing difference cannot be attributed solely to rendering changes.

## Regional final samples

Each site uses 90 frame intervals at 1366?768. Sites are placed directly to isolate rendering; these are not driving benchmarks. All presets retain identical physics, road connectivity and traffic rules. Measurements are GPU/browser-specific and approximately capped at 60 Hz. Resources accumulate as traffic models and regions are first encountered; this table does not demonstrate a long-term leak or prove long-term memory stability. Active pedestrian counts were not instrumented separately.

| Preset | Site | FPS | p95 ms | Max ms | Draws | Triangles | Geometries | Textures |
|---|---|---:|---:|---:|---:|---:|---:|---:|


The same regional test before editing recorded Low town 215 draws / 272244 triangles, Low market 227 / 286926, and Low forest 118 / 190340. Its later preset sweep was interrupted by a development reload, so no complete before/after regional matrix is claimed. Final observed dev startup was 6.58 s versus a 7.59 s baseline observation; warm caches make this unsuitable as a cold-loading guarantee.

The previous supplied static archive expanded to 13,696,011 bytes. The reviewed production output is about 13.75 MB uncompressed (16 files), including a ~2.91 MB JS bundle (~1.03 MB gzip), shared textures and fonts. Most application code size is Three and Rapier; no extra runtime dependencies were introduced.

## What changed

Five bends replace nine, reducing pass geometry and roadside modules. Mountain vegetation candidates fall from 11,300 to 7,800. Road/building/vegetation chunking, culling, terrain LOD, collision streaming and preset budgets remain. NPC category/paint templates share geometry; body details are merged, low-detail silhouettes omit animation, and medium wheel updates are throttled. The unsupported waterfall's transparent pass, shader and ambience are gone. Glass has no live reflection capture. Map relief is built and smoothed once; map redraws remain event-driven/throttled.

## Reproduction and limits

Run npm run dev -- --port 4173, then node tests/benchmark.mjs; --inside switches to cockpit. Run node tests/regions.mjs --profile for the full preset matrix. These scripts require desktop Chrome and Playwright. F3 shows runtime counters. No 30 FPS integrated-graphics claim, 4 GB VRAM claim, exhaustive collision certification or long-duration memory guarantee is made. Browser errors were absent in completed navigation, regional and horn checks; Rapier emits its existing initialization deprecation warning in Node tests.

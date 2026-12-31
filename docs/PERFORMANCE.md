# Performance verification - 28 December 2026

Chrome / Windows / NVIDIA GeForce RTX 3050 Laptop GPU, ANGLE Direct3D11. These are not integrated-GPU measurements. Low targets approximately 30 FPS on supported entry-level systems; that target remains unverified on physical integrated hardware.

## Low preset comparison

Same 1920 x 1080 browser viewport and 30-second driving benchmark, before and after this focused update. Actual internal resolution is deliberately lower after optimization.

| Measurement | Before | Updated |
|---|---:|---:|
| Internal framebuffer | 1305 x 734 | 1152 x 648 |
| Average FPS | 59.36 | 59.80 |
| p95 frame interval | 16.8 ms | 16.8 ms |
| p99 frame interval | 16.9 ms | 16.9 ms |
| Longest interval | 133.3 ms | 83.4 ms |
| Warm draws | 210 | 203 |
| Warm triangles | 282560 | 249404 |
| Warm geometries | 214 | 206 |
| Warm textures | 20 | 19 |
| End draws | 200 | 193 |
| End triangles | 281320 | 248164 |

The run is refresh-rate limited. Rendering load fell, but these measurements do not establish an FPS gain on integrated graphics. Individual stalls vary between runs. Initial loading was approximately 7.5 seconds in the High development-server regional check; production and slower hardware can differ.

Low disables dynamic shadow maps and retains vehicle contact shadows. Medium/High update shadow maps at bounded frequency. Low adapts internal resolution when sustained frame time exceeds its budget. Terrain/vegetation render buffers are built near the player, while road data and lightweight collision descriptions remain global. Built chunks remain cached for revisits, so memory can grow during exploration up to the finite world size.

Run `node tests/benchmark.mjs --low` against the default server on port 4173, or set BENCH_URL. Use `node tests/regions.mjs --profile` for all three presets and regional scenes. Enable Show FPS in Settings. Detailed instrumentation is confined to tests/performance.mjs.

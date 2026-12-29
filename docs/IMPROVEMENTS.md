# TrailForge focused update verification

Same project, current version: 1.1.1. The manual transmission update adds a five-speed H-pattern selector, clutch isolation, shift protection and synchronized cockpit animation. Earlier improvements below remain unchanged. No new dependencies.

## Changes

- Replaced the inverse-square steering cap with a progressive curve and rate-limited response. At 100.8 km/h, the tested steering angle increases from 1.18 to 7.86 degrees. Low-speed lock reaches about 40 degrees. Tyre force limits, suspension, anti-roll and physical rollover remain active.
- Reused physics scratch vectors, cached NPC model templates and shared materials. Shaped low-detail cars, buses, trucks and motorcycles use complementary dither transitions.
- Deferred terrain and vegetation buffer construction to nearby chunks. Global road surveys and collision descriptions remain ready; distant rendering work streams ahead of driving. Built chunks are retained for revisits rather than continuously reconstructed.
- Low uses capped/adaptive resolution, reduced vegetation and terrain detail, and inexpensive vehicle contact shadows. Medium and High retain dynamic shadows with bounded update frequency.
- Initial loading waits for physics, textures, fonts, NPC templates, nearby chunks, shader compilation and cockpit initialization. Progress reports completed phases and actual resource counts.
- Kept concrete limited to the designated tea terrace hairpin. Added a signed forest gate and a gradual asphalt-to-gravel colour transition without a physical road step.
- Sampled building footprints and added simple foundations with streamed static box collisions.
- NPCs enter terminal shoulder parking earlier. Corrected the automated route driver's hazard corridor so steering yaw toward parked cars cannot deadlock the test.
- Ignored generated archives and test artifacts in the development watcher to avoid packaging-related reload/file-lock errors. Removed replaced placeholder generation; no unverified asset/dependency deletion.

## Verification

Production build and strict TypeScript unused-symbol checks pass. Drivetrain, suspension, 21 trails, GPS routing and seven timed-challenge checks pass. Steering checks pass in both directions at 4, 12, 28 and 34 m/s. Dry/wet stability checks pass at 30, 60 and 144 Hz, including the existing extreme-rollover assertion.

Both complete mountain journeys pass with live traffic, all five bends in each direction and all six vehicle classes encountered. Intersection checks report zero unsafe or overlapping cases. All 266 roadside building footprints and streamed building collision boxes pass. Browser checks cover initial loading, horn lifecycle, map routing/zoom/drag/removal, pause, focus loss, reset, headlights, weather and regional rendering without console errors.

Performance measurements and hardware limitations are in PERFORMANCE.md. Automated tests cannot guarantee absence of every hardware-specific issue.

The final uninterrupted regional browser check passed all 13 scenes on each of Low, Medium and High, plus recovery and settings. Clean archive dependency installation and production build passed.

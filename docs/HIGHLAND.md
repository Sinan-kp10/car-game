# Highland Pass — 1.6.0

Follow Crown Summit northwest to the wooden Highland Pass entrance. The new
region extends north of the original forest; the original terrain resolution,
Test Yard, Mud Annex and Rock Annex are retained.

The expedition is approximately 3.15 km including its forest connector, with
310 m of elevation gain and eight 24 m radius hairpins. Passing bays, two
permanent puddles, three progressively deeper mud beds and three distinct rock
sections lead to a 42 × 36 m parking area. Approach the summit through the gap
in its southern fence. The same route returns to the forest.

Use 4WD High on ordinary climbs and Low for controlled crawling and descent.
Engine torque and normal driving physics were not changed. Terrain colliders
are available before render streaming; existing rock and vegetation colliders
activate locally. The map and minimap include the route and viewpoint.

Terrain shares the forest material and streaming system, with batched coarse
coverage for distant valleys. Vegetation remains instanced. Rock render batches
are spatially partitioned. Fixed low-detail mountain meshes respond to live
lighting, weather and altitude-dependent haze. Low-detail terrain adds roughly
60,000 vertices; the northern physics grid adds about 1.5 MB of height samples.

Mud recovery previously rounded every half-second update to at least one byte,
overriding its configured recovery speed. Fractional recovery credit now
preserves the hold period and allows gradual recovery. Existing tire-contact,
traction, displacement and rock geometry systems remain in use.

Historical engine source audit (superseded by the visual/audio refinement below): the existing Wrangler recording is a start/run/stop clip,
and both truck clips are construction-vehicle idle recordings. The previous
mix overlapped all three even at idle and stretched the truck clips broadly.
Runtime processing now smooths loop seams, removes DC, balances loudness,
normalizes blend power and restricts pitch movement. Existing WAV files and
environmental audio are retained. These changes do not constitute newly
recorded Wrangler acceleration audio or a verified subjective quality upgrade.
See the distributed Engine-Audio notice for source and license information.

## Focused validation

- `node --experimental-strip-types tests/highland.mjs`: complete autonomous
  physics ascent/descent using the actual terrain, mud and rock systems;
  summit rail collision queries; mud hold and recovery checks.
- `node tests/highland-browser.mjs`: browser load, summit streaming, morning,
  noon, evening, night, rain and fog states, map destination, audio decoding
  and bounded playback rates. No screenshots are saved by default.
- Drivetrain/suspension, original forest-route and GPS checks pass.
- The existing H-pattern test fails its partial-detent assertion at line 26;
  the tested shifter implementation and test were not modified.

Observed Low-preset summit rendering fell from about 563 to 256 draw calls
after spatial rock partitioning and batching distant terrain. This is an
in-session rendering counter comparison, not a hardware FPS benchmark.
Human driving feel, subjective audio quality and integrated-GPU performance
still need hands-on evaluation. Automated navigation does not establish that
every possible line through an obstacle is traversable.

## Visual/audio refinement (version unchanged)

Restored the earlier six car-engine recordings with adjacent RPM blending and removed the synthetic shift tone. Refined daylight exposure, wet shading, rock normal projection and tire contact shadows. Water now uses denser puddle depth sampling, earthy absorption, a lightweight bed-texture refraction approximation, and wheel/depth-driven ripples and spray. No scene-capture or postprocessing pass was added. Water physics and environmental audio are unchanged. Perceived audio quality and hardware FPS still require hands-on evaluation.
